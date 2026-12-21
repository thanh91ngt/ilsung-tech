package com.ilsungtech.productiongadget
import android.app.Activity
import android.os.Bundle
import android.widget.*
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
class LoginActivity:Activity(){
 override fun onCreate(savedInstanceState:Bundle?){super.onCreate(savedInstanceState)
  val box=LinearLayout(this).apply{orientation=1;setPadding(28,48,28,20)}
  box.addView(TextView(this).apply{text="ILSUNG Production Gadget";textSize=22f})
  val email=EditText(this).apply{hint="Email Supabase"}
  val pass=EditText(this).apply{hint="Mật khẩu";inputType=129}
  val btn=Button(this).apply{text="ĐĂNG NHẬP"};val msg=TextView(this)
  box.addView(email);box.addView(pass);box.addView(btn);box.addView(msg);setContentView(box)
  btn.setOnClickListener{btn.isEnabled=false;Thread{try{
   val c=URL("${BuildConfig.SUPABASE_URL}/auth/v1/token?grant_type=password").openConnection() as HttpURLConnection
   c.requestMethod="POST";c.setRequestProperty("apikey",BuildConfig.SUPABASE_ANON_KEY);c.setRequestProperty("Content-Type","application/json");c.doOutput=true
   c.outputStream.use{it.write(JSONObject().put("email",email.text.toString()).put("password",pass.text.toString()).toString().toByteArray())}
   val raw=(if(c.responseCode in 200..299)c.inputStream else c.errorStream).bufferedReader().use{it.readText()}
   if(c.responseCode !in 200..299)error(JSONObject(raw).optString("msg","Đăng nhập thất bại"))
   val j=JSONObject(raw);val key=MasterKey.Builder(this).setKeyScheme(MasterKey.KeyScheme.AES256_GCM).build()
   val p=EncryptedSharedPreferences.create(this,"ilsung_session",key,EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM)
   p.edit().putString("access",j.getString("access_token")).putString("refresh",j.optString("refresh_token")).apply()
   runOnUiThread{msg.text="Đăng nhập thành công. Thêm Gadget từ màn hình chính.";btn.isEnabled=true}
  }catch(e:Exception){runOnUiThread{msg.text=e.message;btn.isEnabled=true}}}.start()}
 }
}