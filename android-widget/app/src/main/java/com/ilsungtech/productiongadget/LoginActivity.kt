package com.ilsungtech.productiongadget

import android.app.Activity
import android.os.Bundle
import android.content.Intent
import android.net.Uri
import android.widget.Button
import android.widget.EditText
import android.widget.TextView
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

class LoginActivity : Activity() {
    private val versionUrl = "https://raw.githubusercontent.com/thanh91ngt/ilsung-tech/main/android-widget/version.json"
    private val apkUrl = "https://github.com/thanh91ngt/ilsung-tech/releases/latest/download/production-gadget.apk"

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_login)
        val user=findViewById<EditText>(R.id.username); val pass=findViewById<EditText>(R.id.password)
        val status=findViewById<TextView>(R.id.status); val button=findViewById<Button>(R.id.loginButton)
        val updateButton=findViewById<Button>(R.id.updateButton)
        updateButton.setOnClickListener { checkForUpdate(status, updateButton, true) }
        checkForUpdate(status, updateButton, false)
        button.setOnClickListener {
            button.isEnabled=false; status.text="Đang xác thực tài khoản..."
            Thread {
                try {
                    Backend.login(this, user.text.toString(), pass.text.toString())
                    WorkManager.getInstance(this).enqueue(OneTimeWorkRequestBuilder<RefreshWorker>().build())
                    runOnUiThread { status.setTextColor(0xFF16834A.toInt()); status.text="Đăng nhập thành công. Hãy thêm Production Gadget vào màn hình chính."; button.isEnabled=true }
                } catch (e: Exception) {
                    runOnUiThread { status.text=e.message ?: "Đăng nhập thất bại"; button.isEnabled=true }
                }
            }.start()
        }
    }

    private fun checkForUpdate(status: TextView, updateButton: Button, userInitiated: Boolean) {
        updateButton.isEnabled = false
        if (userInitiated) status.text = "Đang kiểm tra phiên bản mới..."
        Thread {
            try {
                val connection = (URL(versionUrl).openConnection() as HttpURLConnection).apply {
                    connectTimeout = 10000; readTimeout = 10000
                    setRequestProperty("Cache-Control", "no-cache")
                }
                val json = connection.inputStream.bufferedReader().use { it.readText() }
                connection.disconnect()
                val remote = JSONObject(json)
                val remoteCode = remote.getInt("versionCode")
                val remoteName = remote.getString("versionName")
                val currentInfo = packageManager.getPackageInfo(packageName, 0)
                val currentCode = currentInfo.versionCode
                runOnUiThread {
                    updateButton.isEnabled = true
                    if (remoteCode > currentCode) {
                        updateButton.text = "Cập nhật ngay · v$remoteName"
                        updateButton.setOnClickListener {
                            startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(apkUrl)))
                        }
                        status.setTextColor(0xFFB54708.toInt())
                        status.text = "Có phiên bản mới v$remoteName. Tải APK và chọn Cập nhật để giữ tài khoản hiện tại."
                    } else {
                        updateButton.text = "Đã là phiên bản mới nhất · v${currentInfo.versionName}"
                        if (userInitiated) {
                            status.setTextColor(0xFF16834A.toInt())
                            status.text = "Production Gadget đang ở phiên bản mới nhất."
                        }
                    }
                }
            } catch (e: Exception) {
                runOnUiThread {
                    updateButton.isEnabled = true
                    updateButton.text = "Kiểm tra cập nhật"
                    if (userInitiated) status.text = "Không kiểm tra được cập nhật: ${e.message ?: "Lỗi kết nối"}"
                }
            }
        }.start()
    }
}
