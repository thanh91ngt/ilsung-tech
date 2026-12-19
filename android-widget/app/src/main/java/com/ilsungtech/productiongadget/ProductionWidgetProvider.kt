package com.ilsungtech.productiongadget

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.Intent
import android.widget.RemoteViews
import androidx.work.ExistingWorkPolicy
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager

class ProductionWidgetProvider : AppWidgetProvider() {
    override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
        ids.forEach { render(context, manager, it, null) }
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
                "widget-refresh", ExistingWorkPolicy.REPLACE,
                OneTimeWorkRequestBuilder<RefreshWorker>().build()
            )
        }

        fun render(context: Context, manager: AppWidgetManager, id: Int, data: Backend.Snapshot?, error: String? = null) {
            val options = manager.getAppWidgetOptions(id)
            // MAX values reflect the user's current resized widget area; MIN values often remain unchanged.
            val width = options.getInt(
                AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH,
                options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 280)
            ).coerceAtLeast(160)
            val height = options.getInt(
                AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT,
                options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 300)
            ).coerceAtLeast(180)

            val compact = width < 260 || height < 285
            val v = RemoteViews(
                context.packageName,
                if (compact) R.layout.widget_production_small else R.layout.widget_production_large
            )

            // Scale type is chosen from actual current dimensions, not the launcher's original minimum size.
            val baseWidth = if (compact) 180f else 280f
            val baseHeight = if (compact) 220f else 300f
            val scale = minOf(width / baseWidth, height / baseHeight).coerceIn(0.78f, 1.18f)
            fun font(viewId: Int, base: Float) {
                v.setTextViewTextSize(viewId, android.util.TypedValue.COMPLEX_UNIT_SP, base * scale)
            }

            font(R.id.shiftInfo, if (compact) 8.5f else 12f)
            font(R.id.scanValue, if (compact) 13f else 25f)
            font(R.id.operationDetail, if (compact) 7.5f else 10.5f)
            font(R.id.manpowerValue, if (compact) 12.5f else 22f)
            font(R.id.manpowerDetail, if (compact) 7.5f else 10.5f)
            font(R.id.otValue, if (compact) 12f else 21f)
            font(R.id.otDetail, if (compact) 7.5f else 10.5f)
            font(R.id.status, if (compact) 7f else 9f)

            val rootPad = (if (compact) 4f else 9f) * scale
            val cardPad = (if (compact) 4f else 8f) * scale
            v.setViewPadding(R.id.widgetRoot, rootPad.toInt(), rootPad.toInt(), rootPad.toInt(), rootPad.toInt())
            listOf(R.id.operationCard, R.id.manpowerCard, R.id.otCard).forEach {
                v.setViewPadding(it, cardPad.toInt(), cardPad.toInt(), cardPad.toInt(), cardPad.toInt())
            }

            val refresh = android.app.PendingIntent.getBroadcast(
                context, 1,
                Intent(context, ProductionWidgetProvider::class.java).setAction(ACTION_REFRESH),
                android.app.PendingIntent.FLAG_UPDATE_CURRENT or android.app.PendingIntent.FLAG_IMMUTABLE
            )
            val web = "https://thanh91ngt.github.io/ilsung-tech/?tab="
            fun tabIntent(tab: String, request: Int) = android.app.PendingIntent.getActivity(
                context, request,
                Intent(Intent.ACTION_VIEW, android.net.Uri.parse(web + tab)),
                android.app.PendingIntent.FLAG_UPDATE_CURRENT or android.app.PendingIntent.FLAG_IMMUTABLE
            )
            v.setOnClickPendingIntent(R.id.shiftInfo, tabIntent("manager", 10))
            v.setOnClickPendingIntent(R.id.scanValue, tabIntent("manager", 11))
            v.setOnClickPendingIntent(R.id.manpowerValue, tabIntent("manpower", 12))
            v.setOnClickPendingIntent(R.id.otValue, tabIntent("otstandard", 13))
            v.setOnClickPendingIntent(R.id.refresh, refresh)

            if (data == null) {
                v.setTextViewText(
                    R.id.status,
                    error?.let { "Lỗi: ${it.take(100)}" }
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
                    "Đạt mục tiêu ${progress}%  ·  Chú ý ${data.attention} Line  ·  Nút thắt ${data.bottleneck}"
                )

                v.setTextViewText(R.id.manpowerValue, "Số lượng  ${fmt(data.manpowerTotal.toDouble())}")
                val mpBalance = when {
                    data.manpowerBalance > 0 -> "+${data.manpowerBalance} (Dư)"
                    data.manpowerBalance < 0 -> "${data.manpowerBalance} (Thiếu)"
                    else -> "0 (Cân bằng)"
                }
                v.setTextViewText(
                    R.id.manpowerDetail,
                    "Tiêu chuẩn ${fmt(data.manpowerStandard.toDouble())}  ·  Balance $mpBalance"
                )
                v.setTextColor(
                    R.id.manpowerDetail,
                    if (data.manpowerBalance < 0) android.graphics.Color.rgb(255,125,125)
                    else if (data.manpowerBalance > 0) android.graphics.Color.rgb(255,209,122)
                    else android.graphics.Color.rgb(112,230,176)
                )

                v.setTextViewText(R.id.otValue, "Tổng  ${fmt(data.otActual)} giờ")
                val otBalance = when {
                    data.otBalance > 0.0001 -> "+${fmt(data.otBalance)} (Vượt)"
                    data.otBalance < -0.0001 -> "${fmt(data.otBalance)} (Còn thiếu)"
                    else -> "0 (Cân bằng)"
                }
                v.setTextViewText(
                    R.id.otDetail,
                    "Tiêu chuẩn ${fmt(data.otStandard)} giờ  ·  Balance $otBalance giờ"
                )
                v.setTextColor(
                    R.id.otDetail,
                    if (data.otBalance > 0.0001) android.graphics.Color.rgb(255,125,125)
                    else if (data.otBalance < -0.0001) android.graphics.Color.rgb(112,230,176)
                    else android.graphics.Color.rgb(214,229,245)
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
