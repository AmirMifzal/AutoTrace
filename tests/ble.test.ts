import { test } from "node:test"
import assert from "node:assert/strict"
import { BleElm, codes, decode } from "../src/ble.ts"
import { setTimeout as wait } from "node:timers/promises"

function mock(noECU = false) {
  const log: string[] = []
  const receiver = Object.assign(new EventTarget(), {
    value: new DataView(new ArrayBuffer(0)),
    startNotifications: async () => {},
    properties: { notify: true, write: true },
  })
  const writer = {
    properties: { write: true },
    async writeValueWithResponse(bytes: Uint8Array) {
      const cmd = new TextDecoder().decode(bytes).trim()
      log.push(cmd)
      const response =
        (
          {
            ATI: "ELM327",
            "0100": noECU ? "NO DATA" : "SEARCHING...\r41 00 80 18 00 00",
            "010D": "410D36",
            "010C": "410C1AF8",
            "03": "43010300",
            "0101": "410181070101",
            "020C00": "420C001AF8",
          } as Record<string, string>
        )[cmd] ?? (cmd.startsWith("AT") ? "OK" : "NO DATA")
      for (const part of [
        response.slice(0, 3),
        response.slice(3) + "\r",
        ">",
      ]) {
        receiver.value = new DataView(new TextEncoder().encode(part).buffer)
        receiver.dispatchEvent(new Event("characteristicvaluechanged"))
      }
    },
  }
  const device = Object.assign(new EventTarget(), {
    name: "OBDII",
    gatt: {
      disconnect() {},
      async connect() {
        return {
          async getPrimaryService(id: number) {
            assert.equal(id, 0xfff0)
            return {
              async getCharacteristic(k: number) {
                if (k === 0xfff1) return receiver
                assert.equal(k, 0xfff2)
                return writer
              },
            }
          },
        }
      },
    },
  })
  return {
    log,
    device,
    picker: {
      async requestDevice() {
        return device
      },
    },
  }
}
test("BLE adapter validates ECU, polls, reads diagnostics and drops old samples", async () => {
  const { device, picker, log } = mock()
  let status = ""
  const ble = new BleElm(
    (label) => {
      status = label
    },
    () => {},
  )
  try {
    assert.equal(await ble.choose(picker), "OBDII")
    assert.equal(status, "Connected")
    await wait(450)
    assert.deepEqual(ble.snapshot(Date.now()), { rpm: 1726, speed: 54 })
    assert.deepEqual(ble.snapshot(Date.now() + 11000), {})
    const scan = await ble.scan()
    assert.deepEqual(scan.codes, ["P0300"])
    assert.ok(scan.ready.includes("Catalyst incomplete"))
    assert.equal(scan.freeze.rpm, 1726)
    assert.ok(
      log.every((x) =>
        /^(AT(I|Z|E0|L0|S0|H0|SP0)|01(00|01|0C|0D)|02(0C|0D)00|03)$/.test(x),
      ),
    )
    device.dispatchEvent(new Event("gattserverdisconnected"))
    assert.equal(status, "Reconnecting")
    assert.deepEqual(ble.snapshot(Date.now()), {})
  } finally {
    ble.close()
  }
  assert.equal(status, "Disconnected")
})
test("no ECU response never marks the vehicle connected", async () => {
  const labels: string[] = []
  const ble = new BleElm(
    (s) => labels.push(s),
    () => {},
  )
  await assert.rejects(ble.choose(mock(true).picker), /no ECU response/)
  assert.ok(!labels.includes("Connected"))
  assert.equal(labels.at(-1), "Disconnected")
})
test("BLE parser rejects incomplete readings and handles multi-frame faults", () => {
  assert.equal(decode("0C", "410C01"), undefined)
  assert.equal(decode("42", "414236B0"), 14)
  assert.equal(decode("05", "410580"), 88)
  assert.equal(codes("NO DATA"), null)
  assert.deepEqual(codes("00B\r0:43040300C100\r1:40018001"), [
    "P0300",
    "U0100",
    "C0001",
    "B0001",
  ])
})
