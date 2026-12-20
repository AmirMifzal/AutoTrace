import {type Vehicle,type Point,type Trip,type Scan,enrich} from './model.ts'
export const demo:Vehicle={id:'demo',name:'Honda Civic RS',make:'Honda',model:'Civic RS',year:2023,capacity:1.5,fuel:'Petrol',transmission:'CVT',odo:28456,tank:47,image:'/civic.webp',adapter:'Sample adapter'}
const route=[[3.126,101.677],[3.13,101.682],[3.136,101.684],[3.138,101.689],[3.137,101.694],[3.14,101.697],[3.145,101.698],[3.148,101.703],[3.148,101.711],[3.151,101.715],[3.155,101.713]]
export function sample(i:number,n=180,seed=0):Point{
 const f=i/n,b=f*(route.length-1),j=Math.min(Math.floor(b),route.length-2),a=route[j],z=route[j+1]
 const speed=Math.max(0,Math.round(53+23*Math.sin(i*.26+seed)+11*Math.sin(i*.61)+7*Math.cos(i*1.6)))
 const rpm=Math.round(850+speed*20+260*Math.sin(i*.42+seed))
 return enrich({t:0,lat:a[0]+(z[0]-a[0])*(b-j),lng:a[1]+(z[1]-a[1])*(b-j),heading:Math.atan2(z[1]-a[1],z[0]-a[0])*180/Math.PI,speed,gps:speed-1,rpm,temp:Math.round(87+2*Math.sin(i*.24)+1.4*Math.sin(i*.61)),fuel:Math.round(71-3*f+.6*Math.cos(i*.3)),intake:34,load:Math.round(25+speed*.29),throttle:Math.round(speed*.56),volts:14.1,rate:1+speed*(.049+seed*.002)},true)
}
export const preview=Array.from({length:48},(_,i)=>({...sample(i+49),t:Date.now()-(48-i)*1000,fuel:Math.round(69.6-i*.04+Math.sin(i*.37)*.44)}))
Object.assign(preview.at(-1)!,{speed:72,rpm:2340,temp:88,fuel:68,gps:71})
export function examples():Trip[]{
 const pairs=[['Mid Valley','KLCC'],['Bangsar','Bukit Bintang'],['KL Sentral','Ampang Park'],['Brickfields','Pavilion KL']]
 return Array.from({length:10},(_,k)=>{
 const n=160+k*11,start=Date.now()-(k*1.6*86400+3600+n*6)*1000
 const points=Array.from({length:n+1},(_,i)=>{
 const p=sample(i,n,k);p.t=start+i*6000
 if(i===43||i===102||(k%3&&i===133)){p.rpm=4750;p.load=89}
 if(k>0&&k%2===0&&i===88)p.volts=11
 return p
 })
 return {id:'demo-'+k,car:'demo',start,end:points[n].t,price:2.05,from:pairs[k%4][0],to:pairs[k%4][1],points}
 })
}
export const demoScan:Scan={t:Date.now()-3600000,location:'Kuala Lumpur',codes:[],pids:['01','04','05','0C','0D','0F','11','2F','42','5E'],ready:['MIL off','Misfire – ready','Fuel system – ready','Catalyst – ready'],freeze:{t:0}}
