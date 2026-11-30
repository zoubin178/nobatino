'use client';

import React, { useEffect, useState, useMemo } from 'react';
import {
  supabase,
  SalonSettings,
  ServiceItem,
  BookingItem,
} from '../lib/supabase';

const WEEK_DAYS = [
  { id: 6, label: 'شنبه', short: 'ش' },
  { id: 0, label: 'یکشنبه', short: 'ی' },
  { id: 1, label: 'دوشنبه', short: 'د' },
  { id: 2, label: 'سه‌شنبه', short: 'س' },
  { id: 3, label: 'چهارشنبه', short: 'چ' },
  { id: 4, label: 'پنج‌شنبه', short: 'پ' },
  { id: 5, label: 'جمعه', short: 'ج' },
];

const DURATION_OPTIONS = [15, 30, 45, 60, 90, 120, 150, 180, 240];

// تبدیل خودکار اعداد فارسی و عربی به انگلیسی
function normalizeDigits(str: string): string {
  return str
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
}

function timeToMinutes(t: string): number {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
}

function minutesToTime(mins: number): string {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function toLocalDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatPersianDate(dateKey: string): {
  weekday: string;
  dayMonth: string;
  full: string;
} {
  if (!dateKey || !dateKey.includes('-')) {
    return { weekday: '', dayMonth: '', full: '' };
  }
  const [y, m, d] = dateKey.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  const weekday = new Intl.DateTimeFormat('fa-IR', { weekday: 'long' }).format(date);
  const dayMonth = new Intl.DateTimeFormat('fa-IR', {
    day: 'numeric',
    month: 'long',
  }).format(date);
  return { weekday, dayMonth, full: `${weekday}، ${dayMonth}` };
}

function formatPrice(price: number): string {
  return new Intl.NumberFormat('fa-IR').format(price) + ' تومان';
}

function formatDuration(mins: number): string {
  if (mins < 60) return `${mins} دقیقه`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m === 0 ? `${h} ساعت` : `${h} ساعت و ${m} دقیقه`;
}

function extractErrorMessage(err: unknown): string {
  if (!err) return 'خطای ناشناخته در اتصال به پایگاه داده';
  if (typeof err === 'object' && err !== null) {
    const e = err as { message?: string; code?: string; details?: string };
    const parts = [
      e.message,
      e.code ? `(کد خطا: ${e.code})` : '',
      e.details,
    ].filter(Boolean);
    if (parts.length > 0) return parts.join(' — ');
  }
  if (err instanceof Error) return err.message;
  return String(err);
}

export default function NobatinoApp() {
  const [role, setRole] = useState<'client' | 'admin'>('client');
  const [adminUnlocked, setAdminUnlocked] = useState(false);
  const [showPinModal, setShowPinModal] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState('');

  // داده‌های دیتابیس
  const [settings, setSettings] = useState<SalonSettings | null>(null);
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [bookings, setBookings] = useState<BookingItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [dbError, setDbError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // مراحل رزرو مشتری
  const [clientStep, setClientStep] = useState<1 | 2 | 3 | 4>(1);
  const [selectedService, setSelectedService] = useState<ServiceItem | null>(null);
  const [selectedDate, setSelectedDate] = useState<string>('');
  const [selectedSlot, setSelectedSlot] = useState<string>('');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [bookingError, setBookingError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [lastBooked, setLastBooked] = useState<BookingItem | null>(null);

  // تب‌های پنل مدیریت
  const [adminTab, setAdminTab] = useState<'bookings' | 'services' | 'settings'>('bookings');
  const [adminDateFilter, setAdminDateFilter] = useState<string>('');

  // فرم افزودن/ویرایش خدمت
  const [editingService, setEditingService] = useState<ServiceItem | null>(null);
  const [srvTitle, setSrvTitle] = useState('');
  const [srvPrice, setSrvPrice] = useState('');
  const [srvDuration, setSrvDuration] = useState(30);
  const [showServiceForm, setShowServiceForm] = useState(false);

  // فرم تنظیمات سالن
  const [formSettings, setFormSettings] = useState<SalonSettings | null>(null);
  const [leaveDateInput, setLeaveDateInput] = useState<string>('');

  const showToastMsg = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  };

  // دریافت اطلاعات اولیه از Supabase
  const fetchAllData = async () => {
    setLoading(true);
    setDbError(null);
    try {
      const [settingsRes, servicesRes, bookingsRes] = await Promise.all([
        supabase.from('salon_settings').select('*').eq('id', 1).single(),
        supabase
          .from('services')
          .select('*')
          .eq('is_active', true)
          .order('created_at', { ascending: true }),
        supabase
          .from('bookings')
          .select('*')
          .eq('status', 'confirmed')
          .order('start_time', { ascending: true }),
      ]);

      if (settingsRes.error) throw settingsRes.error;
      if (servicesRes.error) throw servicesRes.error;
      if (bookingsRes.error) throw bookingsRes.error;

      setSettings(settingsRes.data as SalonSettings);
      setFormSettings(settingsRes.data as SalonSettings);
      setServices((servicesRes.data as ServiceItem[]) || []);
      setBookings((bookingsRes.data as BookingItem[]) || []);
    } catch (err: unknown) {
      setDbError(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const todayStr = toLocalDateKey(new Date());
    setAdminDateFilter(todayStr);
    setLeaveDateInput(todayStr);
    fetchAllData();
  }, []);

  // تولید ۳۰ روز آینده برای تقویم مشتری
  const upcomingDays = useMemo(() => {
    if (!adminDateFilter) return [];
    const days: { dateKey: string; dayOfWeek: number; isOpen: boolean }[] = [];
    const today = new Date();
    for (let i = 0; i < 30; i++) {
      const d = new Date(today);
      d.setDate(today.getDate() + i);
      const dateKey = toLocalDateKey(d);
      const dow = d.getDay();
      const isWorkDay = settings?.work_days?.includes(dow) ?? true;
      const isClosed = settings?.closed_dates?.includes(dateKey) ?? false;
      days.push({
        dateKey,
        dayOfWeek: dow,
        isOpen: isWorkDay && !isClosed,
      });
    }
    return days;
  }, [settings, adminDateFilter]);

  // انتخاب اولین روز باز به صورت پیش‌فرض
  useEffect(() => {
    if (!selectedDate && upcomingDays.length > 0) {
      const firstOpen = upcomingDays.find((d) => d.isOpen);
      if (firstOpen) setSelectedDate(firstOpen.dateKey);
    }
  }, [upcomingDays, selectedDate]);

  // محاسبه پویای ساعت‌های خالی با گام ۱۵ دقیقه‌ای و جلوگیری از همپوشانی
  const availableSlots = useMemo(() => {
    if (!settings || !selectedService || !selectedDate) return [];
    const dayInfo = upcomingDays.find((d) => d.dateKey === selectedDate);
    if (!dayInfo || !dayInfo.isOpen) return [];

    const workStart = timeToMinutes(settings.start_time);
    const workEnd = timeToMinutes(settings.end_time);
    const breakStart = settings.has_break ? timeToMinutes(settings.break_start) : -1;
    const breakEnd = settings.has_break ? timeToMinutes(settings.break_end) : -1;
    const duration = selectedService.duration_minutes;

    const dayBookings = bookings.filter(
      (b) => b.booking_date === selectedDate && b.status === 'confirmed'
    );

    const now = new Date();
    const todayKey = toLocalDateKey(now);
    const currentMinutes = now.getHours() * 60 + now.getMinutes();

    const slots: string[] = [];
    for (let t = workStart; t + duration <= workEnd; t += 15) {
      const slotEnd = t + duration;

      if (selectedDate === todayKey && t <= currentMinutes + 15) continue;

      if (settings.has_break && t < breakEnd && slotEnd > breakStart) {
        continue;
      }

      const hasConflict = dayBookings.some((b) => {
        const bStart = timeToMinutes(b.start_time);
        const bEnd = timeToMinutes(b.end_time);
        return t < bEnd && slotEnd > bStart;
      });

      if (!hasConflict) {
        slots.push(minutesToTime(t));
      }
    }
    return slots;
  }, [settings, selectedService, selectedDate, bookings, upcomingDays]);

  // ثبت نهایی نوبت در Supabase
  const handleConfirmBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    setBookingError('');

    const cleanName = customerName.trim();
    const cleanPhone = normalizeDigits(customerPhone.trim());

    if (cleanName.length < 2) {
      setBookingError('لطفاً نام و نام خانوادگی خود را وارد کنید.');
      return;
    }
    if (!/^09\d{9}$/.test(cleanPhone)) {
      setBookingError('شماره موبایل باید ۱۱ رقم و با ۰۹ شروع شود.');
      return;
    }
    if (!selectedService || !selectedDate || !selectedSlot) return;

    setSubmitting(true);
    try {
      const { data: userActiveBookings, error: checkUserErr } = await supabase
        .from('bookings')
        .select('id')
        .eq('customer_phone', cleanPhone)
        .eq('status', 'confirmed')
        .gte('booking_date', toLocalDateKey(new Date()));

      if (checkUserErr) throw checkUserErr;
      if ((userActiveBookings?.length || 0) >= 2) {
        setBookingError('شما هم‌اکنون ۲ نوبت فعال دارید و امکان ثبت نوبت سوم وجود ندارد.');
        setSubmitting(false);
        return;
      }

      const startMins = timeToMinutes(selectedSlot);
      const endMins = startMins + selectedService.duration_minutes;
      const endTimeStr = minutesToTime(endMins);

      const { data: sameDayBookings, error: dayErr } = await supabase
        .from('bookings')
        .select('*')
        .eq('booking_date', selectedDate)
        .eq('status', 'confirmed');

      if (dayErr) throw dayErr;

      const conflict = (sameDayBookings || []).some((b) => {
        const bStart = timeToMinutes(b.start_time);
        const bEnd = timeToMinutes(b.end_time);
        return startMins < bEnd && endMins > bStart;
      });

      if (conflict) {
        setBookingError('این زمان به تازگی توسط مشتری دیگری رزرو شد. لطفاً ساعت دیگری انتخاب کنید.');
        await fetchAllData();
        setSubmitting(false);
        return;
      }

      const { data: inserted, error: insertErr } = await supabase
        .from('bookings')
        .insert({
          service_id: selectedService.id,
          service_title: selectedService.title,
          service_price: selectedService.price,
          duration_minutes: selectedService.duration_minutes,
          booking_date: selectedDate,
          start_time: selectedSlot,
          end_time: endTimeStr,
          customer_name: cleanName,
          customer_phone: cleanPhone,
          status: 'confirmed',
        })
        .select()
        .single();

      if (insertErr) throw insertErr;

      setLastBooked(inserted as BookingItem);
      await fetchAllData();
      setClientStep(4);
    } catch (err: unknown) {
      setBookingError(`خطا در ثبت نوبت: ${extractErrorMessage(err)}`);
    } finally {
      setSubmitting(false);
    }
  };

  // ورود به پنل مدیریت با PIN (با پشتیبانی از اعداد فارسی و انگلیسی)
  const handleAdminAccess = () => {
    if (adminUnlocked) {
      setRole('admin');
      return;
    }
    setPinInput('');
    setPinError('');
    setShowPinModal(true);
  };

  const handlePinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const normalizedInput = normalizeDigits(pinInput.trim());
    const expectedPin = normalizeDigits((settings?.admin_pin || '1234').trim());
    if (normalizedInput === expectedPin) {
      setAdminUnlocked(true);
      setShowPinModal(false);
      setRole('admin');
    } else {
      setPinError('رمز ورود اشتباه است (پیش‌فرض: 1234)');
    }
  };

  // بازگشت به نمای مشتری و قفل کردن مجدد پنل مدیریت برای امنیت
  const handleSwitchToClient = () => {
    setAdminUnlocked(false);
    setRole('client');
    showToastMsg('پنل مدیریت قفل شد.');
  };

  // ذخیره خدمت جدید یا ویرایش‌شده
  const handleSaveService = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = srvTitle.trim();
    const price = Number(normalizeDigits(srvPrice.trim()));
    if (!title || isNaN(price) || price <= 0) {
      showToastMsg('لطفاً نام خدمت و قیمت معتبر وارد کنید.');
      return;
    }

    if (editingService) {
      const { error } = await supabase
        .from('services')
        .update({ title, price, duration_minutes: srvDuration })
        .eq('id', editingService.id);
      if (!error) showToastMsg('خدمت با موفقیت ویرایش شد.');
    } else {
      const { error } = await supabase
        .from('services')
        .insert({ title, price, duration_minutes: srvDuration, is_active: true });
      if (!error) showToastMsg(`خدمت «${title}» اضافه شد.`);
    }

    setShowServiceForm(false);
    setEditingService(null);
    setSrvTitle('');
    setSrvPrice('');
    setSrvDuration(30);
    await fetchAllData();
  };

  // غیرفعال‌سازی (Soft Delete) خدمت
  const handleDeleteService = async (srv: ServiceItem) => {
    const ok = window.confirm(
      `آیا از حذف «${srv.title}» مطمئن هستید؟ (نوبت‌های قبلی این خدمت حفظ می‌شوند)`
    );
    if (!ok) return;
    await supabase.from('services').update({ is_active: false }).eq('id', srv.id);
    showToastMsg('خدمت از منوی مشتریان حذف شد.');
    await fetchAllData();
  };

  // ذخیره تنظیمات سالن
  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formSettings) return;
    if (timeToMinutes(formSettings.end_time) <= timeToMinutes(formSettings.start_time)) {
      showToastMsg('خطا: ساعت پایان کار باید بعد از ساعت شروع باشد.');
      return;
    }
    const cleanPin = normalizeDigits(formSettings.admin_pin.trim()) || '1234';
    const { error } = await supabase
      .from('salon_settings')
      .update({
        salon_name: formSettings.salon_name,
        business_type: formSettings.business_type,
        work_days: formSettings.work_days,
        start_time: formSettings.start_time,
        end_time: formSettings.end_time,
        has_break: formSettings.has_break,
        break_start: formSettings.break_start,
        break_end: formSettings.break_end,
        closed_dates: formSettings.closed_dates,
        admin_pin: cleanPin,
      })
      .eq('id', 1);

    if (!error) {
      showToastMsg('تنظیمات سالن ذخیره شد.');
      await fetchAllData();
    }
  };

  // تغییر وضعیت مرخصی یک تاریخ خاص
  const handleToggleClosedDate = async (dateKey: string) => {
    if (!formSettings) return;
    const isCurrentlyClosed = formSettings.closed_dates.includes(dateKey);
    if (!isCurrentlyClosed) {
      const activeOnDay = bookings.filter(
        (b) => b.booking_date === dateKey && b.status === 'confirmed'
      );
      if (activeOnDay.length > 0) {
        const proceed = window.confirm(
          `هشدار: در این تاریخ ${activeOnDay.length} نوبت فعال ثبت شده است! آیا مطمئن هستید که می‌خواهید این روز را ببندید؟`
        );
        if (!proceed) return;
      }
    }

    const updatedDates = isCurrentlyClosed
      ? formSettings.closed_dates.filter((d) => d !== dateKey)
      : [...formSettings.closed_dates, dateKey];

    setFormSettings({ ...formSettings, closed_dates: updatedDates });
  };

  // لغو نوبت توسط مدیر
  const handleCancelBooking = async (b: BookingItem) => {
    const ok = window.confirm(
      `آیا نوبت «${b.customer_name}» در ساعت ${b.start_time} لغو شود؟`
    );
    if (!ok) return;
    await supabase.from('bookings').update({ status: 'cancelled' }).eq('id', b.id);
    showToastMsg('نوبت لغو شد و ساعت آن دوباره آزاد گردید.');
    await fetchAllData();
  };

  const halfHourOptions = useMemo(() => {
    const list: string[] = [];
    for (let m = 6 * 60; m <= 23 * 60 + 30; m += 30) {
      list.push(minutesToTime(m));
    }
    return list;
  }, []);

  const businessLabel =
    settings?.business_type === 'male' ? 'پیرایشگاه مردانه' : 'آرایشگاه زنانه';

  const adminDayBookings = useMemo(
    () =>
      bookings
        .filter((b) => b.booking_date === adminDateFilter && b.status === 'confirmed')
        .sort((a, b) => timeToMinutes(a.start_time) - timeToMinutes(b.start_time)),
    [bookings, adminDateFilter]
  );

  const totalBookedMinutes = useMemo(
    () => adminDayBookings.reduce((sum, b) => sum + b.duration_minutes, 0),
    [adminDayBookings]
  );

  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-b from-[#EEF3FA] to-[#FDF8F3] flex flex-col items-center justify-center p-6 text-center">
        <div className="w-11 h-11 border-4 border-[#1C3988] border-t-[#D99057] rounded-full animate-spin mb-4" />
        <p className="text-[#1C3988] font-semibold">در حال اتصال به پایگاه داده نوبتینو...</p>
      </div>
    );
  }

  if (dbError) {
    return (
      <div className="min-h-screen bg-gradient-to-b from-[#EEF3FA] to-[#FDF8F3] flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white rounded-2xl p-6 shadow-md border border-red-200 text-center">
          <h2 className="text-lg font-bold text-red-700 mb-2">خطا در اتصال به دیتابیس</h2>
          <p
            dir="ltr"
            className="text-xs text-slate-700 bg-red-50 border border-red-100 rounded-xl p-3 mb-4 font-mono break-words"
          >
            {dbError}
          </p>
          <button
            onClick={fetchAllData}
            className="px-5 py-2.5 rounded-xl bg-[#1C3988] text-white text-sm font-medium"
          >
            تلاش مجدد
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-b from-[#EBF1FA] via-[#F7F9FC] to-[#FDF6EE] flex flex-col items-center py-3 px-3 sm:py-8">
      {/* پیام کوتاه (Toast) */}
      {toast && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 bg-[#1C3988] border border-[#D99057]/50 text-white text-xs sm:text-sm px-4 py-2.5 rounded-xl shadow-lg">
          {toast}
        </div>
      )}

      {/* مودال ورود مدیر */}
      {showPinModal && (
        <div className="fixed inset-0 z-50 bg-[#1C3988]/40 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handlePinSubmit}
            className="bg-white rounded-2xl max-w-xs w-full p-6 shadow-xl border-t-4 border-[#D99057]"
          >
            <h3 className="text-lg font-bold text-[#1C3988] mb-1">ورود صاحب کسب‌وکار</h3>
            <p className="text-xs text-slate-500 mb-4">
              رمز عددی پنل مدیریت را وارد کنید (اعداد فارسی و انگلیسی پشتیبانی می‌شوند)
            </p>
            <input
              type="password"
              inputMode="numeric"
              maxLength={6}
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value)}
              placeholder="••••"
              className="w-full text-center tracking-widest text-xl border-2 border-slate-200 rounded-xl py-2.5 mb-2 focus:outline-none focus:border-[#0067A6] bg-[#F7F9FC]"
              autoFocus
            />
            {pinError && <p className="text-xs text-red-600 mb-3">{pinError}</p>}
            <div className="flex gap-2 mt-3">
              <button
                type="submit"
                className="flex-1 bg-[#1C3988] hover:bg-[#0067A6] text-white py-2.5 rounded-xl text-sm font-semibold transition"
              >
                ورود به پنل
              </button>
              <button
                type="button"
                onClick={() => setShowPinModal(false)}
                className="px-4 py-2.5 rounded-xl bg-slate-100 text-slate-600 text-sm"
              >
                انصراف
              </button>
            </div>
          </form>
        </div>
      )}

      {/* کانتینر اصلی موبایل‌محور */}
      <div className="w-full max-w-md bg-white rounded-3xl shadow-md shadow-[#1C3988]/10 border border-[#1C3988]/15 overflow-hidden">
        {/* هدر اصیل ایرانی با گرادیان لاجوردی و نوار مسی-طلایی */}
        <header className="bg-gradient-to-l from-[#1C3988] via-[#17327A] to-[#0067A6] text-white p-5 border-b-4 border-[#D99057]">
          <div className="flex items-center justify-between gap-2">
            <div>
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold bg-[#D99057]/25 border border-[#D99057]/60 text-[#FFE8D1] px-2.5 py-0.5 rounded-full mb-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-[#D99057]" />
                {businessLabel}
              </span>
              <h1 className="text-lg font-extrabold tracking-tight leading-snug">
                {settings?.salon_name || 'نوبتینو'}
              </h1>
            </div>
            {role === 'client' ? (
              <button
                onClick={handleAdminAccess}
                className="text-xs bg-white/15 hover:bg-white/25 border border-white/25 transition px-3.5 py-2 rounded-xl font-semibold shrink-0"
              >
                پنل مدیریت
              </button>
            ) : (
              <button
                onClick={handleSwitchToClient}
                className="text-xs bg-[#D99057] hover:bg-[#c87f47] text-white px-3.5 py-2 rounded-xl font-bold shadow-sm shrink-0 transition"
              >
                قفل و نمای مشتری
              </button>
            )}
          </div>
        </header>

        {/* ==================== نمای مشتری ==================== */}
        {role === 'client' && (
          <main className="p-5">
            {/* نوار مراحل رزرو */}
            {clientStep < 4 && (
              <div className="flex items-center justify-between text-xs mb-5 bg-[#F4F7FC] p-2 rounded-2xl border border-[#1C3988]/10">
                <span
                  className={`px-2.5 py-1.5 rounded-xl transition ${
                    clientStep === 1
                      ? 'bg-[#1C3988] text-white font-bold shadow-xs'
                      : 'text-slate-500'
                  }`}
                >
                  ۱. انتخاب خدمت
                </span>
                <span className="text-[#D99057] font-bold">←</span>
                <span
                  className={`px-2.5 py-1.5 rounded-xl transition ${
                    clientStep === 2
                      ? 'bg-[#1C3988] text-white font-bold shadow-xs'
                      : 'text-slate-500'
                  }`}
                >
                  ۲. روز و ساعت
                </span>
                <span className="text-[#D99057] font-bold">←</span>
                <span
                  className={`px-2.5 py-1.5 rounded-xl transition ${
                    clientStep === 3
                      ? 'bg-[#1C3988] text-white font-bold shadow-xs'
                      : 'text-slate-500'
                  }`}
                >
                  ۳. ثبت نهایی
                </span>
              </div>
            )}

            {/* مرحله ۱: منوی خدمات */}
            {clientStep === 1 && (
              <div>
                <div className="flex items-center justify-between mb-3">
                  <h2 className="text-base font-extrabold text-[#1C3988]">
                    خدمت مورد نظر را انتخاب کنید
                  </h2>
                  <span className="text-[11px] text-[#0067A6] bg-[#EFF6FF] px-2.5 py-1 rounded-full font-semibold">
                    {services.length} خدمت
                  </span>
                </div>

                {services.length === 0 ? (
                  <div className="text-center py-10 bg-[#FDF8F3] border border-[#D99057]/30 rounded-2xl p-4">
                    <p className="text-sm text-slate-600">
                      صاحب سالن هنوز منوی خدمات خود را تکمیل نکرده است. لطفاً بعداً سر بزنید.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {services.map((srv) => (
                      <div
                        key={srv.id}
                        className="p-4 rounded-2xl border border-[#1C3988]/15 border-r-4 border-r-[#0067A6] bg-gradient-to-l from-[#F8FAFE] to-white hover:border-[#D99057] hover:shadow-sm transition flex items-center justify-between gap-3"
                      >
                        <div>
                          <h3 className="font-bold text-slate-800 text-sm">{srv.title}</h3>
                          <div className="flex flex-wrap items-center gap-2 mt-2 text-xs">
                            <span className="bg-[#EEF4FC] text-[#1C3988] px-2.5 py-0.5 rounded-lg font-medium">
                              ⏱ {formatDuration(srv.duration_minutes)}
                            </span>
                            <span className="bg-[#FDF4EC] text-[#B5652A] border border-[#D99057]/30 px-2.5 py-0.5 rounded-lg font-bold">
                              {formatPrice(srv.price)}
                            </span>
                          </div>
                        </div>
                        <button
                          onClick={() => {
                            setSelectedService(srv);
                            setSelectedSlot('');
                            setClientStep(2);
                          }}
                          className="px-4 py-2.5 rounded-xl bg-[#1C3988] hover:bg-[#0067A6] text-white text-xs font-bold shrink-0 shadow-xs transition"
                        >
                          انتخاب
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* مرحله ۲: تقویم و ساعت‌های خالی */}
            {clientStep === 2 && selectedService && (
              <div>
                <div className="flex items-center justify-between bg-[#FDF8F3] border border-[#D99057]/40 p-3.5 rounded-2xl mb-4">
                  <div className="text-xs">
                    <span className="text-slate-500">خدمت: </span>
                    <strong className="text-[#1C3988]">{selectedService.title}</strong>
                    <span className="text-[#B5652A] font-semibold mr-2">
                      ({formatDuration(selectedService.duration_minutes)})
                    </span>
                  </div>
                  <button
                    onClick={() => setClientStep(1)}
                    className="text-xs text-[#0067A6] font-bold underline"
                  >
                    تغییر
                  </button>
                </div>

                <h3 className="text-sm font-bold text-[#1C3988] mb-2">
                  انتخاب روز (تا ۳۰ روز آینده)
                </h3>
                <div className="flex gap-2 overflow-x-auto pb-2 mb-5">
                  {upcomingDays.map((day) => {
                    const pDate = formatPersianDate(day.dateKey);
                    const isSelected = selectedDate === day.dateKey;
                    return (
                      <button
                        key={day.dateKey}
                        disabled={!day.isOpen}
                        onClick={() => {
                          setSelectedDate(day.dateKey);
                          setSelectedSlot('');
                        }}
                        className={`min-w-[86px] p-2.5 rounded-2xl border text-center shrink-0 transition ${
                          !day.isOpen
                            ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed opacity-60'
                            : isSelected
                            ? 'bg-[#1C3988] text-white border-[#1C3988] border-b-4 border-b-[#D99057] shadow-sm'
                            : 'bg-[#F8FAFE] text-slate-700 border-[#1C3988]/15 hover:border-[#0067A6]'
                        }`}
                      >
                        <div className="text-[11px] opacity-85">{pDate.weekday}</div>
                        <div className="text-xs font-extrabold mt-1">{pDate.dayMonth}</div>
                        {!day.isOpen && <div className="text-[10px] mt-0.5">تعطیل</div>}
                      </button>
                    );
                  })}
                </div>

                <h3 className="text-sm font-bold text-[#1C3988] mb-2">
                  ساعت‌های آزاد برای {selectedDate ? formatPersianDate(selectedDate).full : ''}
                </h3>

                {availableSlots.length === 0 ? (
                  <div className="bg-[#FDF8F3] border border-[#D99057]/30 rounded-2xl p-6 text-center text-sm text-slate-600">
                    در این روز زمان خالی متناسب با مدت‌زمان این خدمت وجود ندارد. لطفاً روز دیگری را انتخاب کنید.
                  </div>
                ) : (
                  <div className="grid grid-cols-3 gap-2 mb-5">
                    {availableSlots.map((slot) => {
                      const active = selectedSlot === slot;
                      return (
                        <button
                          key={slot}
                          onClick={() => setSelectedSlot(slot)}
                          className={`py-2.5 rounded-xl text-sm font-bold border transition ${
                            active
                              ? 'bg-[#0067A6] text-white border-[#0067A6] ring-2 ring-[#D99057]'
                              : 'bg-[#F4F8FD] text-[#1C3988] border-[#0067A6]/20 hover:border-[#0067A6]'
                          }`}
                        >
                          {slot}
                        </button>
                      );
                    })}
                  </div>
                )}

                <div className="flex gap-2 mt-4">
                  <button
                    onClick={() => setClientStep(1)}
                    className="px-4 py-3 rounded-xl bg-slate-100 text-slate-600 text-sm font-semibold"
                  >
                    بازگشت
                  </button>
                  <button
                    disabled={!selectedSlot}
                    onClick={() => {
                      setBookingError('');
                      setClientStep(3);
                    }}
                    className="flex-1 py-3 rounded-xl bg-[#D99057] hover:bg-[#c87f47] disabled:bg-slate-300 text-white text-sm font-extrabold shadow-sm transition"
                  >
                    تأیید ساعت و ادامه
                  </button>
                </div>
              </div>
            )}

            {/* مرحله ۳: ثبت مشخصات مشتری */}
            {clientStep === 3 && selectedService && selectedSlot && (
              <form onSubmit={handleConfirmBooking}>
                <div className="bg-gradient-to-l from-[#F2F6FC] to-[#FDF8F3] p-4 rounded-2xl border border-[#D99057]/40 mb-4 space-y-2 text-xs">
                  <div className="flex justify-between">
                    <span className="text-slate-500">خدمت انتخاب‌شده:</span>
                    <strong className="text-[#1C3988]">{selectedService.title}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">تاریخ:</span>
                    <strong className="text-slate-800">
                      {formatPersianDate(selectedDate).full}
                    </strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">بازه زمانی:</span>
                    <strong className="text-[#0067A6]">
                      {selectedSlot} تا{' '}
                      {minutesToTime(
                        timeToMinutes(selectedSlot) + selectedService.duration_minutes
                      )}
                    </strong>
                  </div>
                  <div className="flex justify-between pt-1 border-t border-slate-200/70">
                    <span className="text-slate-500">هزینه:</span>
                    <strong className="text-[#B5652A]">
                      {formatPrice(selectedService.price)}
                    </strong>
                  </div>
                </div>

                <div className="space-y-3 mb-4">
                  <div>
                    <label className="block text-xs font-bold text-[#1C3988] mb-1">
                      نام و نام خانوادگی
                    </label>
                    <input
                      type="text"
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="مثلاً: سارا محمدی"
                      className="w-full border-2 border-slate-200 rounded-xl px-3.5 py-2.5 text-base sm:text-sm focus:outline-none focus:border-[#0067A6]"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#1C3988] mb-1">
                      شماره موبایل (۱۱ رقم)
                    </label>
                    <input
                      type="tel"
                      dir="ltr"
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                      placeholder="09123456789"
                      className="w-full border-2 border-slate-200 rounded-xl px-3.5 py-2.5 text-base sm:text-sm text-left focus:outline-none focus:border-[#0067A6]"
                      required
                    />
                  </div>
                </div>

                {bookingError && (
                  <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs mb-4">
                    {bookingError}
                  </div>
                )}

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setClientStep(2)}
                    className="px-4 py-3 rounded-xl bg-slate-100 text-slate-600 text-sm font-semibold"
                  >
                    بازگشت
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="flex-1 py-3 rounded-xl bg-[#D99057] hover:bg-[#c87f47] text-white text-sm font-extrabold shadow-sm transition"
                  >
                    {submitting ? 'در حال ثبت نوبت...' : 'ثبت نهایی نوبت'}
                  </button>
                </div>
              </form>
            )}

            {/* مرحله ۴: پیام موفقیت نهایی */}
            {clientStep === 4 && lastBooked && (
              <div className="text-center py-4">
                <div className="w-16 h-16 rounded-full bg-gradient-to-tr from-[#1C3988] to-[#0067A6] text-white ring-4 ring-[#D99057]/40 flex items-center justify-center text-2xl mx-auto mb-3 font-bold">
                  ✓
                </div>
                <h2 className="text-lg font-extrabold text-[#1C3988] mb-1">
                  نوبت شما با موفقیت ثبت شد!
                </h2>
                <p className="text-xs text-slate-500 mb-5">
                  اطلاعات رزرو شما در سامانه ثبت گردید.
                </p>

                <div className="bg-gradient-to-l from-[#F2F6FC] to-[#FDF8F3] rounded-2xl p-4 text-right space-y-2.5 text-xs border border-[#D99057]/40 mb-5">
                  <div className="flex justify-between">
                    <span className="text-slate-500">مشتری:</span>
                    <strong className="text-slate-800">{lastBooked.customer_name}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">خدمت:</span>
                    <strong className="text-[#1C3988]">{lastBooked.service_title}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">تاریخ:</span>
                    <strong>{formatPersianDate(lastBooked.booking_date).full}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">ساعت حضور:</span>
                    <strong className="text-[#B5652A]">
                      {lastBooked.start_time} تا {lastBooked.end_time}
                    </strong>
                  </div>
                </div>

                <button
                  onClick={() => {
                    setClientStep(1);
                    setSelectedService(null);
                    setSelectedSlot('');
                    setCustomerName('');
                    setCustomerPhone('');
                  }}
                  className="w-full py-3 rounded-xl bg-[#1C3988] hover:bg-[#0067A6] text-white text-sm font-bold transition"
                >
                  بازگشت به صفحه اصلی
                </button>
              </div>
            )}
          </main>
        )}

        {/* ==================== پنل صاحب کسب‌وکار ==================== */}
        {role === 'admin' && (
          <div>
            {/* یادآور تغییر رمز پیش‌فرض */}
            {settings?.admin_pin === '1234' && (
              <div className="bg-[#FDF4EC] border-b border-[#D99057]/40 px-4 py-2.5 flex items-center justify-between gap-2 text-[11px] text-[#8A481A]">
                <span>
                  یادآوری امنیتی: رمز پیش‌فرض (<strong>1234</strong>) فعال است؛ آن را تغییر دهید.
                </span>
                <button
                  onClick={() => setAdminTab('settings')}
                  className="underline font-extrabold text-[#1C3988] shrink-0"
                >
                  تغییر رمز
                </button>
              </div>
            )}

            {/* تب‌های مدیریت */}
            <nav className="grid grid-cols-3 border-b border-slate-200 bg-[#F4F7FC] text-xs font-bold">
              <button
                onClick={() => setAdminTab('bookings')}
                className={`py-3.5 border-b-3 transition ${
                  adminTab === 'bookings'
                    ? 'border-[#D99057] text-[#1C3988] bg-white'
                    : 'border-transparent text-slate-500'
                }`}
              >
                نوبت‌ها ({adminDayBookings.length})
              </button>
              <button
                onClick={() => setAdminTab('services')}
                className={`py-3.5 border-b-3 transition ${
                  adminTab === 'services'
                    ? 'border-[#D99057] text-[#1C3988] bg-white'
                    : 'border-transparent text-slate-500'
                }`}
              >
                خدمات ({services.length})
              </button>
              <button
                onClick={() => setAdminTab('settings')}
                className={`py-3.5 border-b-3 transition ${
                  adminTab === 'settings'
                    ? 'border-[#D99057] text-[#1C3988] bg-white'
                    : 'border-transparent text-slate-500'
                }`}
              >
                تنظیمات سالن
              </button>
            </nav>

            <div className="p-5">
              {/* تب ۱: لیست نوبت‌های ثبت‌شده */}
              {adminTab === 'bookings' && (
                <div>
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <label className="text-xs font-bold text-[#1C3988]">
                      انتخاب تاریخ:
                    </label>
                    <input
                      type="date"
                      value={adminDateFilter}
                      onChange={(e) => setAdminDateFilter(e.target.value)}
                      className="border-2 border-slate-200 rounded-xl px-3 py-1.5 text-xs focus:border-[#0067A6] focus:outline-none"
                    />
                  </div>

                  {/* کارت خلاصه آمار روز */}
                  <div className="bg-gradient-to-l from-[#EEF4FC] to-[#FDF8F3] border border-[#1C3988]/15 rounded-2xl p-3 mb-4 flex items-center justify-between text-xs">
                    <span className="text-[#1C3988] font-bold">
                      {formatPersianDate(adminDateFilter).full}
                    </span>
                    <span className="bg-white text-[#B5652A] border border-[#D99057]/40 px-2.5 py-1 rounded-lg font-bold">
                      کارکرد: {formatDuration(totalBookedMinutes)}
                    </span>
                  </div>

                  {adminDayBookings.length === 0 ? (
                    <div className="bg-[#F8FAFE] border border-slate-200 rounded-2xl p-8 text-center text-xs text-slate-500">
                      برای این تاریخ هیچ نوبت ثبت‌شده‌ای وجود ندارد.
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {adminDayBookings.map((b) => (
                        <div
                          key={b.id}
                          className="p-3.5 rounded-2xl border border-[#1C3988]/15 border-r-4 border-r-[#D99057] bg-[#F8FAFE] flex items-center justify-between gap-2"
                        >
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-xs font-bold bg-[#1C3988] text-white px-2.5 py-0.5 rounded-lg">
                                {b.start_time} تا {b.end_time}
                              </span>
                              <span className="text-xs font-extrabold text-slate-800">
                                {b.customer_name}
                              </span>
                            </div>
                            <div className="text-xs text-slate-600 mt-1.5">
                              {b.service_title} •{' '}
                              <a
                                href={`tel:${b.customer_phone}`}
                                className="text-[#0067A6] font-semibold underline"
                              >
                                {b.customer_phone}
                              </a>
                            </div>
                          </div>
                          <button
                            onClick={() => handleCancelBooking(b)}
                            className="text-[11px] text-red-600 hover:bg-red-50 px-2.5 py-1.5 rounded-xl border border-red-200 font-semibold shrink-0"
                          >
                            لغو
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* تب ۲: مدیریت خدمات */}
              {adminTab === 'services' && (
                <div>
                  <div className="flex items-center justify-between mb-4">
                    <h2 className="text-sm font-extrabold text-[#1C3988]">لیست خدمات سالن</h2>
                    <button
                      onClick={() => {
                        setEditingService(null);
                        setSrvTitle('');
                        setSrvPrice('');
                        setSrvDuration(30);
                        setShowServiceForm(true);
                      }}
                      className="px-3.5 py-2 rounded-xl bg-[#D99057] hover:bg-[#c87f47] text-white text-xs font-bold shadow-xs transition"
                    >
                      + افزودن خدمت
                    </button>
                  </div>

                  {showServiceForm && (
                    <form
                      onSubmit={handleSaveService}
                      className="bg-[#F4F8FD] p-4 rounded-2xl border border-[#0067A6]/30 mb-4 space-y-3"
                    >
                      <h3 className="text-xs font-extrabold text-[#1C3988]">
                        {editingService ? 'ویرایش خدمت' : 'تعریف خدمت جدید'}
                      </h3>
                      <input
                        type="text"
                        placeholder="نام خدمت (مثلاً: اصلاح سر و صورت)"
                        value={srvTitle}
                        onChange={(e) => setSrvTitle(e.target.value)}
                        className="w-full border border-slate-300 rounded-xl px-3 py-2 text-base sm:text-xs bg-white"
                        required
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="text"
                          inputMode="numeric"
                          placeholder="قیمت به تومان"
                          value={srvPrice}
                          onChange={(e) => setSrvPrice(e.target.value)}
                          className="w-full border border-slate-300 rounded-xl px-3 py-2 text-base sm:text-xs bg-white"
                          required
                        />
                        <select
                          value={srvDuration}
                          onChange={(e) => setSrvDuration(Number(e.target.value))}
                          className="w-full border border-slate-300 rounded-xl px-3 py-2 text-base sm:text-xs bg-white"
                        >
                          {DURATION_OPTIONS.map((d) => (
                            <option key={d} value={d}>
                              {formatDuration(d)}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="flex gap-2">
                        <button
                          type="submit"
                          className="flex-1 py-2.5 rounded-xl bg-[#1C3988] text-white text-xs font-bold"
                        >
                          ذخیره خدمت
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowServiceForm(false)}
                          className="px-3 py-2.5 rounded-xl bg-slate-200 text-slate-700 text-xs"
                        >
                          انصراف
                        </button>
                      </div>
                    </form>
                  )}

                  <div className="space-y-2.5">
                    {services.map((srv) => (
                      <div
                        key={srv.id}
                        className="p-3.5 rounded-2xl border border-slate-200 bg-[#F8FAFE]/70 flex items-center justify-between gap-2"
                      >
                        <div>
                          <div className="text-xs font-bold text-slate-800">{srv.title}</div>
                          <div className="text-[11px] text-[#0067A6] font-semibold mt-1">
                            {formatDuration(srv.duration_minutes)} • {formatPrice(srv.price)}
                          </div>
                        </div>
                        <div className="flex gap-1.5">
                          <button
                            onClick={() => {
                              setEditingService(srv);
                              setSrvTitle(srv.title);
                              setSrvPrice(String(srv.price));
                              setSrvDuration(srv.duration_minutes);
                              setShowServiceForm(true);
                            }}
                            className="px-2.5 py-1.5 rounded-lg bg-[#EEF4FC] text-[#1C3988] text-[11px] font-bold"
                          >
                            ویرایش
                          </button>
                          <button
                            onClick={() => handleDeleteService(srv)}
                            className="px-2.5 py-1.5 rounded-lg bg-red-50 text-red-600 text-[11px] font-semibold"
                          >
                            حذف
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* تب ۳: تنظیمات ساعات کاری، نوع سالن و مرخصی */}
              {adminTab === 'settings' && formSettings && (
                <form onSubmit={handleSaveSettings} className="space-y-4 text-xs">
                  <div>
                    <label className="block font-bold text-[#1C3988] mb-1">
                      نوع کسب‌وکار
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setFormSettings({ ...formSettings, business_type: 'female' })
                        }
                        className={`py-2.5 rounded-xl border font-bold transition ${
                          formSettings.business_type === 'female'
                            ? 'bg-[#1C3988] text-white border-[#1C3988]'
                            : 'bg-white text-slate-600 border-slate-200'
                        }`}
                      >
                        آرایشگاه زنانه
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setFormSettings({ ...formSettings, business_type: 'male' })
                        }
                        className={`py-2.5 rounded-xl border font-bold transition ${
                          formSettings.business_type === 'male'
                            ? 'bg-[#1C3988] text-white border-[#1C3988]'
                            : 'bg-white text-slate-600 border-slate-200'
                        }`}
                      >
                        پیرایشگاه مردانه
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block font-bold text-[#1C3988] mb-1">
                      نام سالن / پیرایشگاه
                    </label>
                    <input
                      type="text"
                      value={formSettings.salon_name}
                      onChange={(e) =>
                        setFormSettings({ ...formSettings, salon_name: e.target.value })
                      }
                      className="w-full border border-slate-300 rounded-xl px-3 py-2 text-base sm:text-xs"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-[#1C3988] mb-1.5">
                      روزهای کاری هفته
                    </label>
                    <div className="grid grid-cols-7 gap-1">
                      {WEEK_DAYS.map((d) => {
                        const active = formSettings.work_days.includes(d.id);
                        return (
                          <button
                            key={d.id}
                            type="button"
                            onClick={() => {
                              const nextDays = active
                                ? formSettings.work_days.filter((x) => x !== d.id)
                                : [...formSettings.work_days, d.id];
                              setFormSettings({ ...formSettings, work_days: nextDays });
                            }}
                            className={`py-2 rounded-lg font-bold border ${
                              active
                                ? 'bg-[#0067A6] text-white border-[#0067A6]'
                                : 'bg-slate-50 text-slate-400 border-slate-200'
                            }`}
                          >
                            {d.short}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block font-bold text-[#1C3988] mb-1">
                        شروع کار
                      </label>
                      <select
                        value={formSettings.start_time}
                        onChange={(e) =>
                          setFormSettings({ ...formSettings, start_time: e.target.value })
                        }
                        className="w-full border border-slate-300 rounded-xl px-2.5 py-2 text-base sm:text-xs"
                      >
                        {halfHourOptions.map((t) => (
                          <option key={t} value={t}>
                            {t}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block font-bold text-[#1C3988] mb-1">
                        پایان کار
                      </label>
                      <select
                        value={formSettings.end_time}
                        onChange={(e) =>
                          setFormSettings({ ...formSettings, end_time: e.target.value })
                        }
                        className="w-full border border-slate-300 rounded-xl px-2.5 py-2 text-base sm:text-xs"
                      >
                        {halfHourOptions.map((t) => (
                          <option key={t} value={t}>
                            {t}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* ساعت استراحت اختیاری */}
                  <div className="p-3.5 rounded-2xl bg-[#F4F8FD] border border-[#0067A6]/20">
                    <div className="flex items-center justify-between mb-2">
                      <span className="font-bold text-[#1C3988]">
                        ساعت استراحت بین روز
                      </span>
                      <input
                        type="checkbox"
                        checked={formSettings.has_break}
                        onChange={(e) =>
                          setFormSettings({
                            ...formSettings,
                            has_break: e.target.checked,
                          })
                        }
                        className="w-4 h-4 accent-[#1C3988]"
                      />
                    </div>
                    {formSettings.has_break && (
                      <div className="grid grid-cols-2 gap-2 mt-2">
                        <select
                          value={formSettings.break_start}
                          onChange={(e) =>
                            setFormSettings({
                              ...formSettings,
                              break_start: e.target.value,
                            })
                          }
                          className="border border-slate-300 rounded-xl px-2 py-1.5 bg-white text-base sm:text-xs"
                        >
                          {halfHourOptions.map((t) => (
                            <option key={t} value={t}>
                              از {t}
                            </option>
                          ))}
                        </select>
                        <select
                          value={formSettings.break_end}
                          onChange={(e) =>
                            setFormSettings({
                              ...formSettings,
                              break_end: e.target.value,
                            })
                          }
                          className="border border-slate-300 rounded-xl px-2 py-1.5 bg-white text-base sm:text-xs"
                        >
                          {halfHourOptions.map((t) => (
                            <option key={t} value={t}>
                              تا {t}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>

                  {/* ثبت مرخصی / تعطیلی موردی */}
                  <div className="p-3.5 rounded-2xl bg-[#FDF8F3] border border-[#D99057]/35 space-y-2">
                    <label className="block font-bold text-[#8A481A]">
                      ثبت مرخصی / بستن یک روز خاص
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="date"
                        value={leaveDateInput}
                        onChange={(e) => setLeaveDateInput(e.target.value)}
                        className="flex-1 border border-slate-300 rounded-xl px-2.5 py-1.5 bg-white text-base sm:text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => handleToggleClosedDate(leaveDateInput)}
                        className="px-3 py-1.5 rounded-xl bg-[#1C3988] text-white font-semibold"
                      >
                        {formSettings.closed_dates.includes(leaveDateInput)
                          ? 'باز کردن روز'
                          : 'بستن روز'}
                      </button>
                    </div>
                    {formSettings.closed_dates.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {formSettings.closed_dates.map((cd) => (
                          <span
                            key={cd}
                            className="inline-flex items-center gap-1 bg-red-50 text-red-700 border border-red-200 px-2 py-0.5 rounded-lg text-[11px]"
                          >
                            {formatPersianDate(cd).dayMonth}
                            <button
                              type="button"
                              onClick={() => handleToggleClosedDate(cd)}
                              className="font-bold mr-1"
                            >
                              ×
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="block font-bold text-[#1C3988] mb-1">
                      رمز عبور پنل مدیریت (PIN)
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      value={formSettings.admin_pin}
                      onChange={(e) =>
                        setFormSettings({ ...formSettings, admin_pin: e.target.value })
                      }
                      className="w-full border border-slate-300 rounded-xl px-3 py-2 text-left text-base sm:text-xs"
                      dir="ltr"
                    />
                  </div>

                  <button
                    type="submit"
                    className="w-full py-3 rounded-xl bg-[#D99057] hover:bg-[#c87f47] text-white font-extrabold text-sm shadow-sm transition"
                  >
                    ذخیره تنظیمات سالن
                  </button>
                </form>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}