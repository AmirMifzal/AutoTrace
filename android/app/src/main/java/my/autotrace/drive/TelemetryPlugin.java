package my.autotrace.drive;

import android.Manifest;
import android.content.*;
import android.os.Build;
import android.bluetooth.*;
import com.getcapacitor.*;
import com.getcapacitor.annotation.*;
import org.json.*;

@CapacitorPlugin(name="Telemetry",permissions={
    @Permission(alias="devices",strings={Manifest.permission.BLUETOOTH_CONNECT}),
    @Permission(alias="position",strings={Manifest.permission.ACCESS_FINE_LOCATION,Manifest.permission.ACCESS_COARSE_LOCATION})
})
@SuppressWarnings("MissingPermission")
public final class TelemetryPlugin extends Plugin {
    private boolean permitted(String group){return getPermissionState(group)==PermissionState.GRANTED;}
    @PluginMethod public void devices(PluginCall call){
        if(Build.VERSION.SDK_INT>=31&&!permitted("devices")){
            requestPermissionForAlias("devices",call,"paired");return;
        }
        paired(call);
    }
    @PermissionCallback private void paired(PluginCall call){
        try{
            BluetoothAdapter a=getContext().getSystemService(BluetoothManager.class).getAdapter();
            if(a==null||!a.isEnabled()){call.reject("Enable Bluetooth first.");return;}
            JSONArray list=new JSONArray();
            for(BluetoothDevice d:a.getBondedDevices()){
                if(d.getType()==BluetoothDevice.DEVICE_TYPE_LE)continue;
                list.put(new JSObject().put("name",d.getName()==null?"Paired device":d.getName()).put("address",d.getAddress()));
            }
            call.resolve(new JSObject().put("devices",list));
        }catch(Exception e){call.reject("Bluetooth permission required.");}
    }
    @PluginMethod public void connect(PluginCall call){
        try{
            String address=call.getString("address","");
            BluetoothDevice d=getContext().getSystemService(BluetoothManager.class).getAdapter().getRemoteDevice(address);
            if(d.getBondState()!=BluetoothDevice.BOND_BONDED){call.reject("Pair this adapter in Android settings.");return;}
            getContext().startForegroundService(new Intent(getContext(),TripService.class).putExtra("address",address));
            call.resolve();
        }catch(Exception e){call.reject("Cannot connect to this adapter.");}
    }
    @PluginMethod public void gps(PluginCall call){
        if(call.getBoolean("enable",false)&&!permitted("position")){
            requestPermissionForAlias("position",call,"locationResult");return;
        }
        locationResult(call);
    }
    @PermissionCallback private void locationResult(PluginCall call){
        boolean enable=call.getBoolean("enable",false);
        if(enable&&!permitted("position")){call.reject("Precise location permission required.");return;}
        try{
            if(enable||TripService.active!=null)getContext().startForegroundService(new Intent(getContext(),TripService.class).putExtra("gps",enable));
            call.resolve();
        }catch(Exception e){call.reject("Open the app and enable location first.");}
    }
    @PluginMethod public void disconnect(PluginCall call){
        getContext().stopService(new Intent(getContext(),TripService.class));call.resolve();
    }
    @PluginMethod public void record(PluginCall call){
        String id=call.getString("id","");
        getActivity().runOnUiThread(()->{
            TripService service=TripService.active;
            if(!id.isEmpty()&&service==null){call.reject("Enable GPS or connect Bluetooth first.");return;}
            try{if(service!=null)service.record(id);call.resolve();}
            catch(Exception e){call.reject("Recording unavailable. Check permissions.");}
        });
    }
    @PluginMethod public void poll(PluginCall call){
        try{call.resolve(new JSObject(TripService.poll(getContext(),call.getString("trip","")).toString()));}
        catch(Exception e){call.reject("Unable to load local telemetry.");}
    }
    @PluginMethod public void ack(PluginCall call){
        TripService.journal(getContext()).delete("samples","id<=? AND trip=?",new String[]{String.valueOf(call.getData().optLong("id",0L)),call.getString("trip","")});
        call.resolve();
    }
    @PluginMethod public void purge(PluginCall call){
        TripService.journal(getContext()).delete("samples",null,null);call.resolve();
    }
    @PluginMethod public void exportFile(PluginCall call){
        boolean json=call.getBoolean("json",false);
        Intent i=new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
            .setType(json?"application/json":"text/csv")
            .putExtra(Intent.EXTRA_TITLE,json?"autotrace.json":"autotrace.csv");
        startActivityForResult(call,i,"exportResult");
    }
    @ActivityCallback private void exportResult(PluginCall call,androidx.activity.result.ActivityResult result){
        if(call==null)return;
        if(result.getResultCode()!=android.app.Activity.RESULT_OK||result.getData()==null){call.resolve();return;}
        try(java.io.OutputStream out=getContext().getContentResolver().openOutputStream(result.getData().getData(),"wt")){
            out.write(call.getString("text","").getBytes(java.nio.charset.StandardCharsets.UTF_8));call.resolve();
        }catch(Exception e){call.reject("Could not save this export.");}
    }
    @PluginMethod public void scan(PluginCall call){
        TripService s=TripService.active;
        if(s==null||s.elm==null||!"Connected".equals(s.elm.status)){call.reject("Connect an ELM327 first.");return;}
        s.elm.scan((data,error)->{
            if(error!=null){call.reject("Incomplete scan. Check the adapter and ignition.");return;}
            try{call.resolve(new JSObject(data.toString()));}catch(JSONException ex){call.reject("Invalid scan response.");}
        });
    }
}
