package my.autotrace.drive;

import android.bluetooth.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.concurrent.*;
import org.json.*;

@SuppressWarnings("MissingPermission")
final class Elm implements AutoCloseable {
    private static final UUID SPP=UUID.fromString("00001101-0000-1000-8000-00805F9B34FB");
    private final ScheduledExecutorService worker=Executors.newSingleThreadScheduledExecutor();
    private final BluetoothDevice device;
    private volatile BluetoothSocket socket;
    private volatile boolean closed;
    volatile String status="Connecting";
    volatile List<Integer> supported=Collections.emptyList();
    private final Map<Integer,Reading> cache=new ConcurrentHashMap<>();
    private static final class Reading {
        final double value;
        final long stamp=android.os.SystemClock.elapsedRealtime();
        Reading(double value){this.value=value;}
    }
    private int retries=0,misses=0,index=0;
    private final List<Integer> queue=new ArrayList<>();

    Elm(BluetoothDevice device){this.device=device;worker.execute(this::open);}
    private void open(){
        try {
            if(closed)return;
            socket=device.createRfcommSocketToServiceRecord(SPP);
            BluetoothSocket attempt=socket;
            ScheduledExecutorService watchdog=Executors.newSingleThreadScheduledExecutor();
            watchdog.schedule(()->{try{attempt.close();}catch(IOException ignored){}},12,TimeUnit.SECONDS);
            try{attempt.connect();}finally{watchdog.shutdownNow();}
            for(String command:new String[]{"ATZ","ATE0","ATL0","ATS0","ATH0","ATSP0"}) {
                String response=ask(command).trim().toUpperCase(Locale.ROOT);
                if(command.equals("ATZ")?!response.matches("(?s).*(ELM|STN|OBD|VLINK|VIECAR|VGATE|OK).*"):!Arrays.asList(response.split("[\\r\\n]+")).contains("OK"))
                    throw new IOException("Invalid adapter setup response");
            }
            supported=Obd.discover(this::ask);
            queue.clear();
            for(int pid:new int[]{4,5,15,16,17,47,66,94}) {
                for(int fast:new int[]{13,12}) if(supported.contains(fast)) queue.add(fast);
                if(supported.contains(pid)) queue.add(pid);
            }
            index=misses=0;
            for(int pid:new LinkedHashSet<>(queue)){
                Double value=Obd.decode(pid,ask("01"+Obd.hex(pid)),false);
                if(value!=null){cache.put(pid,new Reading(value));break;}
            }
            if(cache.isEmpty())throw new IOException("No valid sensor response");
            status="Connected";
            poll();
        } catch(Exception e){retry();}
    }
    private void retry(){
        shutdownSocket();
        if(closed)return;
        status="Reconnecting";
        supported=Collections.emptyList();
        cache.clear();
        worker.schedule(this::open,Math.min(30,2L<<Math.min(4,retries++)),TimeUnit.SECONDS);
    }
    private void poll(){
        try {
            if(closed||!"Connected".equals(status))return;
            int pid=queue.get(index++%queue.size());
            Double value=Obd.decode(pid,ask("01"+Obd.hex(pid)),false);
            if(value!=null){cache.put(pid,new Reading(value));misses=retries=0;}
            else {cache.remove(pid);if(++misses>=10)throw new IOException("Lost ECU");}
            worker.schedule(this::poll,80,TimeUnit.MILLISECONDS);
        } catch(Exception e){retry();}
    }
    private String ask(String command)throws IOException {
        if(!Obd.allowed.contains(command))throw new IOException("Request not permitted");
        BluetoothSocket s=socket;
        if(closed||s==null||!s.isConnected())throw new IOException("Adapter disconnected");
        InputStream in=s.getInputStream();
        s.getOutputStream().write((command+"\r").getBytes(StandardCharsets.US_ASCII));
        long deadline=android.os.SystemClock.elapsedRealtime()+(command.equals("0100")?12000:4000);
        StringBuilder b=new StringBuilder();
        while(!closed&&android.os.SystemClock.elapsedRealtime()<deadline&&b.length()<4096){
            if(in.available()==0){android.os.SystemClock.sleep(12);continue;}
            int c=in.read();
            if(c<0)break;
            if(c=='>')return b.toString();
            b.append((char)c);
        }
        throw new IOException("ELM327 prompt timeout");
    }
    JSONArray pids(){
        JSONArray a=new JSONArray();
        for(int pid:supported)a.put(Obd.hex(pid));
        return a;
    }
    void snapshot(JSONObject p)throws JSONException{
        long now=android.os.SystemClock.elapsedRealtime();
        for(Map.Entry<Integer,Reading> entry:cache.entrySet()){
            int pid=entry.getKey();
            Reading r=entry.getValue();
            if(now-r.stamp<((pid==12||pid==13)?2500:9000))p.put(Obd.FIELDS.get(pid),r.value);
        }
    }
    interface Result { void finish(JSONObject data,Exception error); }
    void scan(Result callback){
        worker.execute(()->{
            try{
                JSONObject data=new JSONObject().put("t",System.currentTimeMillis()).put("pids",pids());
                List<String> codes=Obd.codes(ask("03"));
                data.put("codes",codes==null?JSONObject.NULL:new JSONArray(codes));
                data.put("ready",supported.contains(1)?new JSONArray(Obd.readiness(ask("0101"))):new JSONArray());
                JSONObject frame=new JSONObject().put("t",0);
                if(codes!=null&&!codes.isEmpty()) for(int pid:Obd.FIELDS.keySet()){
                    if(!supported.contains(pid))continue;
                    Double value=Obd.decode(pid,ask("02"+Obd.hex(pid)+"00"),true);
                    if(value!=null)frame.put(Obd.FIELDS.get(pid),value);
                }
                callback.finish(data.put("freeze",frame),null);
            }catch(Exception e){retry();callback.finish(null,e);}
        });
    }
    private void shutdownSocket(){try{if(socket!=null)socket.close();}catch(IOException ignored){}}
    public void close(){closed=true;shutdownSocket();worker.shutdownNow();cache.clear();}
}
