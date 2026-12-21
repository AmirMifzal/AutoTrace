import { test } from "node:test"
import assert from "node:assert/strict"
import { BleElm, codes, decode } from "../src/ble.ts"
import { setTimeout as wait } from "node:timers/promises"

function mock(noECU = false, overrides: Record<string, string> = {}) {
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
            ...overrides,
          } as Record<string, string>
        )[cmd] ?? (cmd.startsWith("AT") ? "OK" : "NO DATA")
      if (response === "SILENT") return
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
import { fmt, speedCheck, validate } from "../src/model.ts"
test("strict validation preserves valid zeros and rejects invalid readings", () => {
  assert.equal(fmt("fuel", 0), "0")
  assert.equal(fmt("fuel", undefined), "N/A")
  assert.deepEqual(
    validate({
      t: 1,
      speed: 0,
      gps: NaN,
      temp: 216,
      load: 101,
      rpm: -1,
      fuel: 0,
      volts: 0,
    }),
    { t: 1, speed: 0, fuel: 0 },
  )
  for (const raw of [
    "410D00FF",
    "410C10",
    "410D10\r410D12",
    "7F0111",
    "410DZZ",
  ])
    assert.equal(decode("0D", raw), undefined)
  assert.equal(decode("0D", "410D00"), 0)
  assert.equal(decode("42", "4142FFFF"), undefined)
})
test("speed cross-check requires sustained paired samples", () => {
  const rows = [0, 1000, 2000].map((t) => ({ t, speed: 80, gps: 55 }))
  assert.ok(speedCheck(rows))
  assert.ok(!speedCheck([...rows, { t: 3000, speed: 80 }]))
  assert.ok(!speedCheck([...rows, { t: 3000, speed: 80, gps: 78 }]))
  assert.ok(!speedCheck([...rows, { t: 8000, speed: 80, gps: 55 }]))
})
test("setup errors, malformed masks and silent sensors cannot establish a connection", async () => {
  for (const overrides of [
    { ATL0: "?" },
    { "0100": "410000180000FF" },
    { "010C": "NO DATA", "010D": "410F00" },
  ]) {
    const ble = new BleElm(
      () => {},
      () => {},
    )
    await assert.rejects(
      ble.choose(mock(false, overrides as Record<string, string>).picker),
    )
    assert.deepEqual(ble.snapshot(Date.now()), {})
  }
})
test("discovery follows additional pages and skips unsupported signals", async () => {
  const { picker, log } = mock(false, {
    "0100": "410000000001",
    "0120": "412000020000",
    "012F": "412F00",
  })
  const ble = new BleElm(
    () => {},
    () => {},
  )
  try {
    await ble.choose(picker)
    assert.deepEqual(ble.snapshot(Date.now()), { fuel: 0 })
    assert.ok(
      log.includes("0120") && !log.includes("010D") && !log.includes("0140"),
    )
  } finally {
    ble.close()
  }
})
test("a missing prompt expires and reconnects through a fresh handshake", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] })
  const replies: Record<string, string> = {}
  const { picker, log } = mock(false, replies)
  let status = ""
  const ble = new BleElm(
    (s) => (status = s),
    () => {},
  )
  const flush = () => new Promise<void>((resolve) => setImmediate(resolve))
  try {
    await ble.choose(picker)
    replies["010C"] = replies["010D"] = "SILENT"
    t.mock.timers.tick(130)
    await flush()
    t.mock.timers.tick(4001)
    await flush()
    assert.equal(status, "Reconnecting")
    assert.deepEqual(ble.snapshot(Date.now()), {})
    delete replies["010C"]
    delete replies["010D"]
    t.mock.timers.tick(2000)
    await flush()
    assert.equal(status, "Connected")
    assert.equal(log.filter((c) => c === "0100").length, 2)
  } finally {
    ble.close()
  }
})
