# ILSUNG-Tech ERP Output Sync

Chrome Extension Manifest V3 lấy response của API ERP khi người dùng đã đăng nhập trên trang Actual Production Input, làm mới dữ liệu khoảng mỗi 60 giây và gửi dữ liệu sang Supabase Edge Function.

## Cài đặt Chrome Extension
1. Tải repository ZIP từ GitHub và giải nén.
2. Mở `chrome://extensions`.
3. Bật Developer mode.
4. Chọn Load unpacked và chọn thư mục `erp-sync-extension`.
5. Mở Options của tiện ích để cấu hình token.
6. Mở tab ERP: `https://next.il-sungtech.com/desk/visitor-management/actual-production-input`, đăng nhập và giữ tab mở.

## Bảo mật token
1. Mở Supabase Dashboard của project Manpower.
2. Vào Edge Functions → Secrets.
3. Tạo secret tên chính xác `ERP_SYNC_TOKEN`.
4. Giá trị là chuỗi ngẫu nhiên tối thiểu 32 ký tự.
5. Mở Options của extension, dán đúng cùng giá trị vào ERP Sync Token và Save.

Không dùng service_role key trong extension. Supabase service role chỉ được dùng bên trong Edge Function qua biến môi trường runtime. Extension chỉ gửi anon key công khai và ERP_SYNC_TOKEN.

## Đồng bộ
- API: `ilsungtech_erp.api.actual_production_input.get_saved_actual_data_grouped`.
- Nguồn sản lượng: `message.rows[].slots[].output`.
- Ca đêm: 20:00–08:00; ca ngày: 08:00–20:00.
- Null slot bị bỏ qua, không chuyển thành số 0.
- Upsert theo ngày + ca + team + Line + giờ, nên đồng bộ lặp không nhân đôi.
- Chrome và tab ERP cần hoạt động, phiên đăng nhập ERP cần còn hiệu lực.
- Trang ứng dụng đọc dữ liệu ERP và dùng tổng Output tích lũy cho các checkpoint 11:00/23:00, 14:00/02:00, 16:00/04:00 khi đủ dữ liệu giờ tương ứng.

## Supabase
- Table: `perf_erp_hourly_output` (RLS bật; user chỉ đọc được Line đã được cấp quyền).
- Table: `perf_erp_sync_runs` (chỉ service role).
- Edge Function: `erp-hourly-sync` (JWT gateway off; yêu cầu header `x-erp-sync-token`).
