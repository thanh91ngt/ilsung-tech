package com.ilsungtech.productiongadget

import android.content.Context
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey
import okhttp3.Dns
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.dnsoverhttps.DnsOverHttps
import java.io.IOException
import java.net.InetAddress
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Locale
import java.util.TimeZone

object Backend {
    const val BASE = "https://otptuwchthyjgvokldbm.supabase.co"
    const val ANON = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im90cHR1d2NodGh5amd2b2tsZGJtIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTcwOTA4MzEsImV4cCI6MjExMjY2NjgzMX0.nSXgwory4cmv2vA7oD2nUiU7lFGfu7LG2EuuFy-PlPM"
    // System DNS first; secure DNS-over-HTTPS is used as a fallback.
    // Include IPv4 and IPv6 bootstrap addresses so DoH also works on IPv6-only mobile networks.
    private val googleDoh by lazy { DnsOverHttps.Builder().client(OkHttpClient()).url("https://dns.google/dns-query".toHttpUrl()).bootstrapDnsHosts(InetAddress.getByName("8.8.8.8"), InetAddress.getByName("8.8.4.4"), InetAddress.getByName("2001:4860:4860::8888"), InetAddress.getByName("2001:4860:4860::8844")).build() }
    private val cloudflareDoh by lazy { DnsOverHttps.Builder().client(OkHttpClient()).url("https://cloudflare-dns.com/dns-query".toHttpUrl()).bootstrapDnsHosts(InetAddress.getByName("1.1.1.1"), InetAddress.getByName("1.0.0.1"), InetAddress.getByName("2606:4700:4700::1111"), InetAddress.getByName("2606:4700:4700::1001")).build() }
    private val resilientDns = object : Dns {
        override fun lookup(hostname: String): List<InetAddress> {
            try {
                return Dns.SYSTEM.lookup(hostname)
            } catch (systemError: IOException) {
                try {
                    return googleDoh.lookup(hostname)
                } catch (googleError: IOException) {
                    try {
                        return cloudflareDoh.lookup(hostname)
                    } catch (cloudflareError: IOException) {
                        val failure = java.net.UnknownHostException("DNS lookup failed for " + hostname)
                        failure.addSuppressed(systemError)
                        failure.addSuppressed(googleError)
                        failure.addSuppressed(cloudflareError)
                        throw failure
                    }
                }
            }
        }
    }
    private val client = OkHttpClient.Builder().dns(resilientDns).connectTimeout(20, java.util.concurrent.TimeUnit.SECONDS).readTimeout(30, java.util.concurrent.TimeUnit.SECONDS).writeTimeout(30, java.util.concurrent.TimeUnit.SECONDS).retryOnConnectionFailure(true).build()
    private val jsonType = "application/json".toMediaType()
    private fun prefs(c: Context) = EncryptedSharedPreferences.create(
        c,
        "production_gadget_secure",
        MasterKey.Builder(c).setKeyScheme(MasterKey.KeyScheme.AES256_GCM).build(),
        EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
        EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM
    )
    fun access(c: Context) = prefs(c).getString("access", null)
    fun refresh(c: Context) = prefs(c).getString("refresh", null)
    fun save(c: Context, access: String, refresh: String, expiresAt: Long) { prefs(c).edit().putString("access", access).putString("refresh", refresh).putLong("expires_at", expiresAt).apply() }
    fun logout(c: Context) { prefs(c).edit().clear().apply() }

    private fun call(path: String, method: String = "GET", token: String? = null, body: String? = null): String {
        val b = Request.Builder().url(BASE + path).header("apikey", ANON).header("Accept", "application/json")
        if (token != null) b.header("Authorization", "Bearer $token")
        if (body != null) b.header("Content-Type", "application/json")
        val requestBody = body?.toRequestBody(jsonType)
        b.method(method, if (method == "GET") null else requestBody ?: ByteArray(0).toRequestBody(null))
        var lastError: IOException? = null
        for (attempt in 0..2) {
            try {
                client.newCall(b.build()).execute().use { response ->
                    val text = response.body?.string().orEmpty()
                    if (!response.isSuccessful) throw IllegalStateException("Supabase " + response.code + ": " + text.take(240))
                    return text
                }
            } catch (e: IOException) {
                lastError = e
                if (attempt < 2) Thread.sleep(700L * (attempt + 1))
            }
        }
        throw IllegalStateException("Supabase connection failed after 3 attempts: " + (lastError?.message ?: "network error"), lastError)
    }
    fun login(c: Context, username: String, password: String) {
        val body = JSONObject().put("username", username.trim().lowercase()).put("password", password).toString()
        val result = JSONObject(call("/functions/v1/username-login", "POST", body = body))
        if (result.has("error")) throw IllegalStateException(result.optString("error"))
        val session = result.optJSONObject("session") ?: throw IllegalStateException("Không nhận được phiên đăng nhập.")
        val access = session.optString("access_token")
        val refresh = session.optString("refresh_token")
        if (access.isBlank() || refresh.isBlank()) throw IllegalStateException("Phiên đăng nhập không hợp lệ.")
        // username-login intentionally returns only the session tokens.
        // Resolve the authenticated user from Supabase Auth instead of expecting
        // a user object inside the Edge Function response.
        val authUser = JSONObject(call("/auth/v1/user", token = access))
        val userId = authUser.optString("id")
        if (userId.isBlank()) throw IllegalStateException("Supabase không trả về ID người dùng.")
        save(c, access, refresh, System.currentTimeMillis()/1000 + session.optLong("expires_in", 3600))
        val profileRows = JSONArray(call("/rest/v1/profiles?select=role,approved,username&id=eq.$userId", token = access))
        val profile = profileRows.optJSONObject(0) ?: run {
            logout(c)
            throw IllegalStateException("Tài khoản chưa có hồ sơ Production Performance.")
        }
        if (!profile.optBoolean("approved", false)) { logout(c); throw IllegalStateException("Tài khoản chưa được duyệt.") }
    }
    @Synchronized private fun validToken(c: Context): String {
        val token = access(c) ?: throw IllegalStateException("Cần đăng nhập lại.")
        val expiry = prefs(c).getLong("expires_at", 0L)
        if (expiry > System.currentTimeMillis()/1000 + 90) return token
        val refreshToken = refresh(c) ?: throw IllegalStateException("Phiên hết hạn. Hãy đăng nhập lại.")
        val body = JSONObject().put("refresh_token", refreshToken).toString()
        val renewed = JSONObject(call("/auth/v1/token?grant_type=refresh_token", "POST", body = body))
        val nextAccess = renewed.optString("access_token")
        val nextRefresh = renewed.optString("refresh_token")
        if (nextAccess.isBlank() || nextRefresh.isBlank()) throw IllegalStateException("Phiên hết hạn. Hãy đăng nhập lại.")
        save(c, nextAccess, nextRefresh, System.currentTimeMillis()/1000 + renewed.optLong("expires_in",3600))
        return nextAccess
    }
    private fun get(c: Context, path: String) = JSONArray(call(path, token = validToken(c)))
    private fun enc(s: String) = java.net.URLEncoder.encode(s, "UTF-8")
    private fun dateShift(): Pair<String, String> {
        val tz = TimeZone.getTimeZone("Asia/Ho_Chi_Minh")
        val cal = Calendar.getInstance(tz); val hour = cal.get(Calendar.HOUR_OF_DAY)
        if (hour < 8) cal.add(Calendar.DATE, -1)
        val date = SimpleDateFormat("yyyy-MM-dd", Locale.US).apply { timeZone = tz }.format(cal.time)
        return date to if (hour in 8..19) "day" else "night"
    }
    private fun number(o: JSONObject?, key: String) = o?.optDouble(key, 0.0) ?: 0.0
    data class Snapshot(val date: String, val shift: String, val scan: Double, val target: Double, val attention: Int, val bottleneck: String, val manpowerTotal: Int, val manpowerStandard: Int, val manpowerBalance: Int, val otActual: Double, val otStandard: Double, val otBalance: Double, val otOver: Int, val otBelow: Int, val lineCount: Int)

    fun snapshot(c: Context): Snapshot {
        val (date, shift) = dateShift()
        val days = get(c, "/rest/v1/perf_days?select=id,production_date,shift&production_date=eq.$date&shift=eq.$shift&order=created_at.desc&limit=1")
        if (days.length() == 0) throw IllegalStateException("Chưa có dữ liệu ngày/ca hiện tại.")
        val dayId = days.getJSONObject(0).getString("id")
        val lines = get(c, "/rest/v1/perf_lines?select=id,line_name,uph,meal_minutes,ot_hours&day_id=eq.$dayId&order=sort_order.asc")
        val erp = get(c, "/rest/v1/perf_erp_hourly_output?select=line_name,output_qty&production_date=eq.$date&shift=eq.$shift")
        val manpower = get(c, "/rest/v1/perf_manpower?select=line_id,standard_employee,standard_leader,standard_support,actual_employee,actual_leader,actual_support")
        val ot = get(c, "/rest/v1/perf_ot_daily?select=line_id,standard_1,standard_2,standard_25,standard_3,standard_35,actual_1,actual_2,actual_25,actual_3,actual_35")
        val scanByLine = mutableMapOf<String, Double>()
        for (i in 0 until erp.length()) { val row = erp.getJSONObject(i); val key = row.optString("line_name").trim().lowercase(); scanByLine[key] = (scanByLine[key] ?: 0.0) + number(row, "output_qty") }
        val mByLine = mutableMapOf<String, JSONObject>(); for (i in 0 until manpower.length()) { val r=manpower.getJSONObject(i); mByLine[r.optString("line_id")]=r }
        val oByLine = mutableMapOf<String, JSONObject>(); for (i in 0 until ot.length()) { val r=ot.getJSONObject(i); oByLine[r.optString("line_id")]=r }
        var scan=0.0; var target=0.0; var attention=0; var bottleneck="—"; var lowest=Double.MAX_VALUE
        var manpowerTotal=0; var manpowerStandard=0; var otActual=0.0; var otStandard=0.0; var otOver=0; var otBelow=0
        for (i in 0 until lines.length()) {
            val line=lines.getJSONObject(i); val id=line.getString("id"); val name=line.optString("line_name")
            val qty=scanByLine[name.trim().lowercase()] ?: 0.0; scan += qty
            val uph=number(line,"uph"); val meal=number(line,"meal_minutes")/60.0
            val otHours=number(line,"ot_hours"); val productive=(9.0-meal-10.0/60.0+otHours-(if(otHours>=2.5)0.5 else 0.0)).coerceAtLeast(0.0)
            val goal=kotlin.math.floor(uph*productive); target += goal
            val rate=if(goal>0) qty/goal else 0.0
            if(qty==0.0 || rate<0.90) attention++
            if(rate<lowest){lowest=rate;bottleneck=name}
            val m=mByLine[id]
            if(m!=null){ val std=number(m,"standard_employee")+number(m,"standard_leader")+number(m,"standard_support"); val act=number(m,"actual_employee")+number(m,"actual_leader")+number(m,"actual_support"); manpowerStandard+=std.toInt(); manpowerTotal+=act.toInt() }
            val o=oByLine[id]
            if(o!=null){
                // OT is measured in hours per Line: each duration bucket
                // contributes once when its count is greater than zero,
                // regardless of how many employees are registered in that bucket.
                val keys=listOf("1" to 1.0,"2" to 2.0,"25" to 2.5,"3" to 3.0,"35" to 3.5)
                var stdHours=0.0
                var actualHours=0.0
                for((k,h) in keys){
                    if(number(o,"standard_$k")>0.0) stdHours+=h
                    if(number(o,"actual_$k")>0.0) actualHours+=h
                }
                otStandard+=stdHours
                otActual+=actualHours
                if(actualHours>stdHours)otOver++
                if(stdHours>actualHours)otBelow++
            }
        }
        val lineCount=lines.length()
        val manpowerBalance=manpowerTotal-manpowerStandard
        val otBalance=otActual-otStandard
        return Snapshot(date,shift,scan,target,attention,bottleneck,manpowerTotal,manpowerStandard,manpowerBalance,otActual,otStandard,otBalance,otOver,otBelow,lineCount)
    }
}
