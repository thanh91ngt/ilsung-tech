package com.ilsungtech.productiongadget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.Intent
import android.widget.RemoteViews
import androidx.work.ExistingWorkPolicy
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager

// Select a compact, content-first layout for small launcher cells and a spacious layout otherwise.
class ProductionWidgetProvider : AppWidgetProvider() {
    override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
        ids.forEach { id -> render(context, manager, id, null) }
        enqueue(context)
    }
    override fun onAppWidgetOptionsChanged(context: Context, manager: AppWidgetManager, appWidgetId: Int, newOptions: android.os.Bundle) {
        render(context, manager, appWidgetId, null)
        enqueue(context)
    }
    override fun onReceive(context: Context, intent: Intent) {
        super.onReceive(context, intent)
        if (intent.action == ACTION_REFRESH) enqueue(context)
    }
    companion object {
        const val ACTION_REFRESH = "com.ilsungtech.productiongadget.REFRESH"

        fun enqueue(context: Context) {
            WorkManager.getInstance(context).enqueueUniqueWork(
                "widget-refresh",
                ExistingWorkPolicy.REPLACE,
                OneTimeWorkRequestBuilder<RefreshWorker>().build()
            )
        }

        fun render(context: Context, manager: AppWidgetManager, id: Int, data: Backend.Snapshot?, error: String? = null) {
            val options = manager.getAppWidgetOptions(id)
            val width = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 280).coerceAtLeast(180)
            val height = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 300).coerceAtLeast(220)
            val compact = width < 260 || height < 280
            val v = RemoteViews(
                context.packageName,
                if (compact) R.layout.widget_production_small else R.layout.widget_production_large
            )

            // Compact and large layouts use separate baselines so text stays readable at both sizes.
            val scale = if (compact) {
                minOf(width / 180f, height / 220f).coerceIn(0.90f, 1.15f)
            } else {
                minOf(width / 280f, height / 300f).coerceIn(0.85f, 1.25f)
            }
            fun font(viewId: Int, base: Float) {
                v.setTextViewTextSize(viewId, android.util.TypedValue.COMPLEX_UNIT_SP, base * scale)
            }
            font(R.id.shiftInfo, if (compact) 8f else 12f)
            font(R.id.scanValue, if (compact) 14f else 27f)
            font(R.id.operationDetail, if (compact) 7.5f else 11f)
            font(R.id.manpowerValue, if (compact) 13f else 25f)
            font(R.id.manpowerDetail, if (compact) 7.5f else 12f)
            font(R.id.otValue, if (compact) 12f else 23f)
            font(R.id.otDetail, if (compact) 7.5f else 12f)
            font(R.id.status, if (compact) 7f else 10f)

            val rootPadding = if (compact) (5 * scale).toInt() else (12 * scale).toInt()
            val cardPadding = if (compact) (4 * scale).toInt() else (12 * scale).toInt()
            v.setViewPadding(R.id.widgetRoot, rootPadding, rootPadding, rootPadding, rootPadding)
            listOf(R.id.operationCard, R.id.manpowerCard, R.id.otCard).forEach {
                v.setViewPadding(it, cardPadding, cardPadding, cardPadding, cardPadding)
            }

            val refresh = PendingIntent.getBroadcast(
                context, 1,
                Intent(context, ProductionWidgetProvider::class.java).setAction(ACTION_REFRESH),
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
            val web = "https://thanh91ngt.github.io/ilsung-tech/?tab="
            fun tabIntent(tab: String, request: Int): PendingIntent {
                val view = Intent(Intent.ACTION_VIEW, android.net.Uri.parse(web + tab))
                return PendingIntent.getActivity(
                    context, request, view,
                    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
                )
            }
            v.setOnClickPendingIntent(R.id.shiftInfo, tabIntent("manager", 10))
            v.setOnClickPendingIntent(R.id.scanValue, tabIntent("manager", 11))
            v.setOnClickPendingIntent(R.id.manpowerValue, tabIntent("manpower", 12))
            v.setOnClickPendingIntent(R.id.otValue, tabIntent("otstandard", 13))
            v.setOnClickPendingIntent(R.id.refresh, refresh)

            if (data == null) {
                v.setTextViewText(
                    R.id.status,
                    error?.let { "Lỗi: ${it.take(150)}" }
                        ?: if (Backend.access(context) == null) "Cần đăng nhập trong ứng dụng"
                        else "Chưa tải được dữ liệu · Chạm ↻ để thử lại"
                )
            } else {
                v.setTextViewText(R.id.shiftInfo, "${data.date} · ${if (data.shift == "day") "Ca ngày" else "Ca đêm"}")
                val progress = if (data.target > 0) ((data.scan / data.target) * 100).toInt().coerceIn(0, 100) else 0
                v.setTextViewText(R.id.scanValue, "SCAN  ${fmt(data.scan)} / ${fmt(data.target)}")
                v.setProgressBar(R.id.scanProgress, 100, progress, false)
                v.setTextViewText(
                    R.id.operationDetail,
                    "Đạt mục tiêu ${progress}%  ·  Cần chú ý ${data.attention} Line  ·  Nút thắt ${data.bottleneck}"
                )
                v.setTextViewText(R.id.manpowerValue, "Số lượng  ${fmt(data.manpowerTotal.toDouble())}")
                val manpowerBalanceText = if (data.manpowerBalance > 0) "+${data.manpowerBalance} (Dư)"
                    else if (data.manpowerBalance < 0) "${data.manpowerBalance} (Thiếu)" else "0 (Cân bằng)"
                v.setTextViewText(
                    R.id.manpowerDetail,
                    "Tiêu chuẩn ${fmt(data.manpowerStandard.toDouble())}  ·  Balance $manpowerBalanceText"
                )
                v.setTextColor(
                    R.id.manpowerDetail,
                    if (data.manpowerBalance < 0) android.graphics.Color.rgb(255, 125, 125)
                    else if (data.manpowerBalance > 0) android.graphics.Color.rgb(255, 209, 122)
                    else android.graphics.Color.rgb(112, 230, 176)
                )
                v.setTextViewText(R.id.otValue, "Tổng  ${fmt(data.otActual)} giờ")
                val otBalanceText = if (data.otBalance > 0.0001) "+${fmt(data.otBalance)} (Vượt)"
                    else if (data.otBalance < -0.0001) "${fmt(data.otBalance)} (Còn thiếu)" else "0 (Cân bằng)"
                v.setTextViewText(
                    R.id.otDetail,
                    "Tiêu chuẩn ${fmt(data.otStandard)} giờ  ·  Balance $otBalanceText giờ"
                )
                v.setTextColor(
                    R.id.otDetail,
                    if (data.otBalance > 0.0001) android.graphics.Color.rgb(255, 125, 125)
                    else if (data.otBalance < -0.0001) android.graphics.Color.rgb(112, 230, 176)
                    else android.graphics.Color.rgb(214, 229, 245)
                )
                v.setTextViewText(
                    R.id.status,
                    "Cập nhật: ${java.text.SimpleDateFormat("HH:mm:ss", java.util.Locale.getDefault()).format(java.util.Date())} · Chạm ↻ để làm mới"
                )
            }
            manager.updateAppWidget(id, v)
        }

        private fun fmt(n: Double) = java.text.DecimalFormat("#,##0.#").format(n)
    }
}
