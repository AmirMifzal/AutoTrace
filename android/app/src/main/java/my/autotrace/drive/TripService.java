package my.autotrace.drive;

import android.app.*;
import android.content.*;
import android.content.pm.ServiceInfo;
import android.os.*;
import android.hardware.*;
import android.bluetooth.*;
import android.location.*;
import android.database.*;
import android.database.sqlite.*;
import org.json.*;

@SuppressWarnings("MissingPermission")
public final class TripService extends Service implements LocationListener, SensorEventListener {
    static volatile TripService active;
    static volatile String failure;
    volatile Elm elm;
    volatile boolean gps;
    private volatile Location fix;
    volatile String recording="";
    private final Handler clock=new Handler(Looper.getMainLooper());
    private SensorManager sensors;
    private LocationManager location;
    private float peak=-1;
    private PowerManager.WakeLock recordingLock;
    private static SQLiteDatabase db;
    static synchronized SQLiteDatabase journal(Context c){
        if(db==null){
            db=c.openOrCreateDatabase("journey.db",MODE_PRIVATE,null);
            db.execSQL("CREATE TABLE IF NOT EXISTS samples (id INTEGER PRIMARY KEY AUTOINCREMENT, trip TEXT NOT NULL, data TEXT NOT NULL)");
        }
        return db;
    }
    static JSONObject poll(Context c,String trip)throws JSONException{
        TripService a=active;
        Elm e=a==null?null:a.elm;
        JSONObject out=new JSONObject().put("gps",a!=null&&a.gps)
            .put("status",e==null?"Disconnected":e.status)
            .put("pids",e==null?new JSONArray():e.pids())
            .put("point",a==null?new JSONObject().put("t",System.currentTimeMillis()):a.snapshot(false))
            .put("recording",a==null?"":a.recording);
        if(failure!=null){out.put("error",failure);failure=null;}
        JSONArray rows=new JSONArray();
        long last=0;
        try(Cursor cursor=journal(c).rawQuery("SELECT id,data FROM samples WHERE trip=? ORDER BY id LIMIT 250",new String[]{trip})){
            while(cursor.moveToNext()){last=cursor.getLong(0);rows.put(new JSONObject(cursor.getString(1)));}
        }
        return out.put("rows",rows).put("lastId",last);
    }
    @Override public IBinder onBind(Intent intent){return null;}
    @Override public void onCreate(){
        super.onCreate();
        sensors=getSystemService(SensorManager.class);
        recordingLock=getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK,"AutoTrace:Journey");
        recordingLock.setReferenceCounted(false);
        location=getSystemService(LocationManager.class);
        getSystemService(NotificationManager.class).createNotificationChannel(
            new NotificationChannel("drive","Vehicle monitoring",NotificationManager.IMPORTANCE_LOW));
        active=this;
    }
    private void foreground(){
        PendingIntent open=PendingIntent.getActivity(this,0,new Intent(this,MainActivity.class),PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
        Notification n=new Notification.Builder(this,"drive").setSmallIcon(android.R.drawable.ic_menu_mylocation)
            .setContentTitle("AutoTrace").setContentText(recording.isEmpty()?"Vehicle monitoring active":"Recording trip locally")
            .setContentIntent(open).setOngoing(true).build();
        int mask=(gps?ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION:0)|(elm!=null?ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE:0);
        if(mask==0){stopSelf();return;}
        if(Build.VERSION.SDK_INT>=29) startForeground(11,n,mask); else startForeground(11,n);
    }
    @Override public int onStartCommand(Intent intent,int flags,int id){
        try{
            if(intent==null){stopSelf();return START_NOT_STICKY;}
            String address=intent.getStringExtra("address");
            if(address!=null){
                BluetoothDevice device=getSystemService(BluetoothManager.class).getAdapter().getRemoteDevice(address);
                if(elm!=null)elm.close();
                elm=new Elm(device);
            }
            if(intent.hasExtra("gps"))gps=intent.getBooleanExtra("gps",false);
            foreground();
            if(intent.hasExtra("gps")){
                location.removeUpdates(this);fix=null;
                if(gps)location.requestLocationUpdates(LocationManager.GPS_PROVIDER,1000,0,this);
            }
        }catch(Exception ex){failure="Could not start monitoring. Check GPS and Bluetooth permissions.";stopSelf();}
        return START_NOT_STICKY;
    }
    synchronized void record(String id){
        recording=id;
        if(recordingLock.isHeld())recordingLock.release();
        clock.removeCallbacks(tick);
        sensors.unregisterListener(this);
        if(!id.isEmpty()){
            recordingLock.acquire(30*60*1000L);
            Sensor sensor=sensors.getDefaultSensor(Sensor.TYPE_LINEAR_ACCELERATION);
            if(sensor!=null)sensors.registerListener(this,sensor,SensorManager.SENSOR_DELAY_GAME);
            clock.post(tick);
        }
        foreground();
    }
    private final Runnable tick=new Runnable(){
        public void run(){
            synchronized(TripService.this){
                if(recording.isEmpty())return;
                try{
                    if(!recordingLock.isHeld())recordingLock.acquire(30*60*1000L);
                    ContentValues row=new ContentValues();
                    row.put("trip",recording);row.put("data",snapshot(true).toString());
                    journal(TripService.this).insertOrThrow("samples",null,row);
                }catch(Exception ex){failure="Recording interrupted. Check available storage.";}
                clock.postDelayed(this,1000);
            }
        }
    };
    synchronized JSONObject snapshot(boolean reset)throws JSONException{
        JSONObject p=new JSONObject().put("t",System.currentTimeMillis());
        Elm e=elm;
        if(e!=null)e.snapshot(p);
        Location f=fix;
        if(gps&&f!=null&&SystemClock.elapsedRealtimeNanos()-f.getElapsedRealtimeNanos()<5_000_000_000L){
            p.put("lat",f.getLatitude()).put("lng",f.getLongitude());
            if(f.hasSpeed())p.put("gps",3.6*f.getSpeed());
            if(f.hasBearing())p.put("heading",f.getBearing());
        }
        if(peak>=0)p.put("motion",peak);
        if(reset)peak=-1;
        return p;
    }
    @Override public void onLocationChanged(Location l){if(l.hasAccuracy()&&l.getAccuracy()<=60)fix=l;}
    @Override public void onProviderEnabled(String p){}
    @Override public void onProviderDisabled(String p){fix=null;failure="GPS disabled in device settings";}
    @Override public void onStatusChanged(String p,int s,Bundle b){}
    @Override public void onSensorChanged(SensorEvent event){
        float[] v=event.values;
        peak=Math.max(peak,(float)Math.sqrt(v[0]*v[0]+v[1]*v[1]+v[2]*v[2]));
    }
    @Override public void onAccuracyChanged(Sensor s,int accuracy){}
    @Override public void onDestroy(){
        active=null;
        if(recordingLock.isHeld())recordingLock.release();
        clock.removeCallbacksAndMessages(null);
        sensors.unregisterListener(this);location.removeUpdates(this);
        if(elm!=null)elm.close();
        super.onDestroy();
    }
}
