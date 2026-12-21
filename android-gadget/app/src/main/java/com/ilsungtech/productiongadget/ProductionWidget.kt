package com.ilsungtech.productiongadget
import android.appwidget.*
import android.content.*
import android.widget.RemoteViews
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey
import org.json.*
import java.net.*
import java.time.LocalDate
import java.time.format.DateTimeFormatter
class ProductionWidget:AppWidgetProvider(){
 companion object{
  private fun prefs(c:Context)=c.getSharedPreferences("gadget_state",0)
  private fun token(c:Context):String?{val k=MasterKey.Builder(c).setKeyScheme(MasterKey.KeyScheme.AES256_GCM).build();return EncryptedSharedPreferences.create(c,"ilsung_session",k,EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM).getString("access",null)}
  fun refresh(c:Context){val m=AppWidgetManager.getInstance(c);m.getAppWidgetIds(ComponentName(c,ProductionWidget::class.java)).forEach{draw(c,m,it)}}
  private fun pi(c:Context,id:Int,a:String)=PendingIntent.getBroadcast(c,id*37+a.hashCode(),Intent(c,ProductionWidget::class.java).setAction("gadget.$a").putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID,id),PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
  private fun api(path:String,t:String):JSONArray{val x=URL("${BuildConfig.SUPABASE_URL}/rest/v1/$path").openConnection() as HttpURLConnection;x.setRequestProperty("apikey",BuildConfig.SUPABASE_ANON_KEY);x.setRequestProperty("Authorization","Bearer $t");val code=x.responseCode;val s=(if(code in 200..299)x.inputStream else x.errorStream).bufferedReader().use{it.readText()};if(code !in 200..299)error("Supabase $code: $s");return JSONArray(s)}
  private fun draw(c:Context,m:AppWidgetManager,id:Int){
   val p=prefs(c);val shift=p.getString("shift","Day")!!;val date=p.getString("date",LocalDate.now().toString())!!
   val v=RemoteViews(c.packageName,R.layout.widget);v.setTextViewText(R.id.date,LocalDate.parse(date).format(DateTimeFormatter.ofPattern("dd/MM/yyyy")))
   v.setTextViewText(R.id.day,if(shift=="Day")"● CA NGÀY" else "CA NGÀY");v.setTextViewText(R.id.night,if(shift=="Night")"● CA ĐÊM" else "CA ĐÊM")
   v.setOnClickPendingIntent(R.id.day,pi(c,id,"DAY"));v.setOnClickPendingIntent(R.id.night,pi(c,id,"NIGHT"));v.setOnClickPendingIntent(R.id.reload,pi(c,id,"REFRESH"));v.setOnClickPendingIntent(R.id.prev,pi(c,id,"PREV"));v.setOnClickPendingIntent(R.id.next,pi(c,id,"NEXT"))
   v.setTextViewText(R.id.status,"Đang đồng bộ…");m.updateAppWidget(id,v)
   Thread{try{
    val t=token(c)?:error("Mở ứng dụng và đăng nhập Supabase trước.")
    val d=api("perf_days?select=id&production_date=eq.$date&shift=eq.$shift&limit=1",t);if(d.length()==0)error("Không có dữ liệu ca/ngày này.")
    val dayId=d.getJSONObject(0).getString("id");val ls=api("perf_lines?select=id,line_name,uph&day_id=eq.$dayId&order=sort_order.asc",t)
    var actual=0.0;var target=0.0;val text=StringBuilder()
    for(i in 0 until ls.length()){val l=ls.getJSONObject(i);val cps=api("perf_checkpoints?select=target,machine_press,scan,updated_at&line_id=eq.${l.getString("id")}&order=updated_at.desc&limit=1",t);val cp=if(cps.length()>0)cps.getJSONObject(0) else JSONObject();val tg=cp.optDouble("target",0.0);val qty=maxOf(cp.optDouble("scan",0.0),cp.optDouble("machine_press",0.0));actual+=qty;target+=tg;text.append(l.optString("line_name")).append(" • ").append(qty.toInt()).append("/").append(tg.toInt()).append(if(qty>=tg)" • ĐẠT" else " • THIẾU").append("\n")}
    v.setTextViewText(R.id.actual,actual.toInt().toString());v.setTextViewText(R.id.target,target.toInt().toString());v.setTextViewText(R.id.balance,(actual-target).toInt().toString());v.setTextViewText(R.id.lines,text.toString());v.setTextViewText(R.id.status,"Dữ liệu theo quyền RLS • $shift")
   }catch(e:Exception){v.setTextViewText(R.id.lines,e.message?:"Lỗi tải dữ liệu");v.setTextViewText(R.id.status,"Kiểm tra đăng nhập / quyền truy cập")}
   m.updateAppWidget(id,v)}.start()
  }
 }
 override fun onReceive(c:Context,i:Intent){super.onReceive(c,i);val p=prefs(c);val dt=LocalDate.parse(p.getString("date",LocalDate.now().toString()));when(i.action){"gadget.DAY"->p.edit().putString("shift","Day").apply();"gadget.NIGHT"->p.edit().putString("shift","Night").apply();"gadget.PREV"->p.edit().putString("date",dt.minusDays(1).toString()).apply();"gadget.NEXT"->p.edit().putString("date",dt.plusDays(1).toString()).apply()};refresh(c)}
 override fun onUpdate(c:Context,m:AppWidgetManager,ids:IntArray){ids.forEach{draw(c,m,it)}}
}