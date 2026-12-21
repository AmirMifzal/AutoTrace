package my.autotrace.drive;
import java.util.*;
public class ObdTest {
 public static void main(String[] args)throws Exception{
  assert Obd.decode(12,"010C\r41 0C 1A F8\r>",false)==1726;
  assert Obd.decode(0x42,"414236B0",false)==14;
  assert Obd.decode(0x5e,"415E0064",false)==5;
  assert Obd.decode(5,"42050080",true)==88;
  assert Obd.decode(13,"410D00",false)==0;
  assert Obd.decode(13,"410D0001",false)==null;
  assert Obd.decode(13,"410D10\r410D20",false)==null;
  assert Obd.decode(66,"4142FFFF",false)==null;
  assert Obd.decode(5,"NO DATA",false)==null;
  assert Obd.decode(12,"410C12",false)==null;
  assert Obd.discover(cmd->cmd.equals("0100")?"410000180001":"412000020000").equals(List.of(12,13,32,47));
  assert Obd.codes("43 02 03 00 C1 00").equals(List.of("P0300","U0100"));
  assert Obd.codes("43 00 00 00 00 00 00").isEmpty();
  assert Obd.codes("00B\r0:43040300C100\r1:40018001").equals(List.of("P0300","U0100","C0001","B0001"));
  assert Obd.codes("NO DATA")==null;
  assert Obd.readiness("410181070101").contains("Catalyst incomplete");
  assert !Obd.allowed.contains("04")&&!Obd.allowed.contains("ATSH7E0");
  System.out.println("OBD fixtures passed");
 }
}
