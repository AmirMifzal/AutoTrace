package my.autotrace.drive;

import java.io.IOException;
import java.util.*;

// Transport independent. This is the complete set of requests allowed on the wire.
final class Obd {
    interface Link { String ask(String command) throws IOException; }
    static final Map<Integer,String> FIELDS = Map.ofEntries(
        Map.entry(0x0D,"speed"), Map.entry(0x0C,"rpm"), Map.entry(4,"load"),
        Map.entry(5,"temp"), Map.entry(0x0F,"intake"), Map.entry(0x10,"maf"),
        Map.entry(0x11,"throttle"), Map.entry(0x2F,"fuel"), Map.entry(0x42,"volts"),
        Map.entry(0x5E,"rate"));
    static String hex(int i) { return String.format(Locale.ROOT,"%02X",i); }
    static final Set<String> allowed = new HashSet<>(Arrays.asList(
        "ATZ","ATE0","ATL0","ATS0","ATH0","ATSP0","03","0101"));
    static {
        for (int i=0;i<=0xC0;i+=32) allowed.add("01"+hex(i));
        for (int pid:FIELDS.keySet()) {
            allowed.add("01"+hex(pid));
            allowed.add("02"+hex(pid)+"00");
        }
    }
    static List<String> payloads(String raw,String prefix) {
        List<String> result = new ArrayList<>();
        StringBuilder multi = new StringBuilder();
        for (String line:raw.toUpperCase(Locale.ROOT).split("[\\r\\n>]+")) {
            String s=line.replace(" ","").replace("SEARCHING...","");
            if (s.matches("[0-9A-F]:[0-9A-F]+")) {
                if (s.startsWith("0:")) {
                    if (multi.length()>0) result.add(multi.toString());
                    multi.setLength(0);
                }
                multi.append(s.substring(2));
            } else if (s.startsWith(prefix)&&s.matches("([0-9A-F]{2})+")) result.add(s);
        }
        if (multi.length()>0) result.add(multi.toString());
        result.removeIf(line->!line.startsWith(prefix)||line.length()%2!=0);
        result.replaceAll(line->line.substring(prefix.length()));
        return result;
    }
    static List<Integer> discover(Link link) throws IOException {
        List<Integer> result=new ArrayList<>();
        for (int base=0;base<=0xC0;base+=32) {
            long mask=0;
            List<String> replies=payloads(link.ask("01"+hex(base)),"41"+hex(base));
            for (String s:replies) if(s.length()==8) mask|=Long.parseLong(s.substring(0,8),16);
            if(base==0&&mask==0) throw new IOException("No supported PIDs reported");
            for(int n=1;n<=32;n++) if((mask&(1L<<(32-n)))!=0) result.add(base+n);
            if((mask&1)==0) break;
        }
        return result;
    }
    static Double decode(int pid,String raw,boolean frame) {
        String prefix=(frame?"42":"41")+hex(pid)+(frame?"00":"");
        int width=(pid==12||pid==16||pid==66||pid==94)?4:2;
        Set<String> matches=new HashSet<>(payloads(raw,prefix));
        matches.removeIf(v->v.length()!=width);
        if(matches.size()!=1)return null;
        for(String s:matches) {
            int a=Integer.parseInt(s.substring(0,2),16);
            if(pid==0x0C||pid==0x10||pid==0x42||pid==0x5E){
                if(s.length()<4)continue;
                double ab=Integer.parseInt(s.substring(0,4),16);
                if(pid==66&&(ab<4000||ab>60000)||pid==94&&ab>20000)return null;
                return ab/(pid==0x0C?4:pid==0x10?100:pid==0x42?1000:20);
            }
            if(pid==0x0D)return (double)a;
            if(pid==5||pid==0x0F)return a-40.0;
            if(pid==4||pid==0x11||pid==0x2F)return a*100.0/255;
        }
        return null;
    }
    static List<String> codes(String raw) {
        Set<String> out=new LinkedHashSet<>();
        boolean valid=false;
        for(String s:payloads(raw,"43")) {
            if(s.isEmpty())continue;
            if(s.length()%4==2) {
                int count=Integer.parseInt(s.substring(0,2),16);
                if(s.length()<2+4*count)continue;
                s=s.substring(2,2+4*count);
            }
            valid=true;
            for(int i=0;i<s.length();i+=4) {
                int value=Integer.parseInt(s.substring(i,i+4),16);
                if(value!=0)out.add(String.format(Locale.ROOT,"%c%04X","PCBU".charAt(value>>14),value&0x3FFF));
            }
        }
        return valid?new ArrayList<>(out):null;
    }
    static List<String> readiness(String raw) {
        List<String> out=new ArrayList<>();
        for(String s:payloads(raw,"4101")) {
            if(s.length()<8)continue;
            int a=Integer.parseInt(s.substring(0,2),16),b=Integer.parseInt(s.substring(2,4),16);
            int c=Integer.parseInt(s.substring(4,6),16),d=Integer.parseInt(s.substring(6,8),16);
            out.add((a>=128?"MIL on":"MIL off")+" ("+(a&127)+" codes)");
            String[] common={"Misfire","Fuel system","Components"};
            String[] extra=(b&8)==0?
                new String[]{"Catalyst","Heated catalyst","EVAP","Secondary air","A/C","Oxygen sensor","Oxygen heater","EGR"}:
                new String[]{"NMHC catalyst","NOx/SCR","","Boost","","Exhaust sensor","PM filter","EGR"};
            for(int i=0;i<3;i++)if((b&(1<<i))!=0)out.add(common[i]+((b&(16<<i))==0?" ready":" incomplete"));
            for(int i=0;i<8;i++)if(!extra[i].isEmpty()&&(c&(1<<i))!=0)out.add(extra[i]+((d&(1<<i))==0?" ready":" incomplete"));
        }
        return out;
    }
}
