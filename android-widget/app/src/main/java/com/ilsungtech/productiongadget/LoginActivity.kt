package com.ilsungtech.productiongadget

import android.app.Activity
import android.os.Bundle
import android.widget.Button
import android.widget.EditText
import android.widget.TextView
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager

class LoginActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_login)
        val user=findViewById<EditText>(R.id.username); val pass=findViewById<EditText>(R.id.password)
        val status=findViewById<TextView>(R.id.status); val button=findViewById<Button>(R.id.loginButton)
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
}
