package com.ilsungtech.productiongadget

import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import androidx.work.CoroutineWorker
import androidx.work.WorkerParameters
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

class RefreshWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result = withContext(Dispatchers.IO) {
        val manager=AppWidgetManager.getInstance(applicationContext)
        val ids=manager.getAppWidgetIds(ComponentName(applicationContext,ProductionWidgetProvider::class.java))
        return@withContext try {
            if (Backend.access(applicationContext)==null) throw IllegalStateException("Chưa đăng nhập")
            val data=Backend.snapshot(applicationContext)
            ids.forEach { ProductionWidgetProvider.render(applicationContext,manager,it,data) }
            Result.success()
        } catch (e: Exception) {
            ids.forEach { ProductionWidgetProvider.render(applicationContext,manager,it,null,e.message ?: e.javaClass.simpleName) }
            Result.failure()
        }
    }
}
