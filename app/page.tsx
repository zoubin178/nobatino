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

function getHoursUntil(bookingDate: string, startTime: string): number {
  const [y, m, d] = bookingDate.split('-').map(Number);
  const [hh, mm] = startTime.split(':').map(Number);
  const target = new Date(y, m - 1, d, hh, mm, 0);
  const now = new Date();
  return (target.getTime() - now.getTime()) / (1000 * 60 * 60);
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

// کامپوننت انیمیشن قیچی و شانه در وسط صفحه
function CrossedScissorsCombEmblem() {
  return (
    <div className="relative w-28 h-28 mx-auto mb-5 rounded-full bg-gradient-to-br from-[#1C3988] via-[#0067A6] to-[#1C3988] flex items-center justify-center animate-emblem-ring border-4 border-[#D99057]/40 overflow-visible">
      {/* قیچی */}
      <svg
        viewBox="0 0 64 64"
        className="w-16 h-16 absolute animate-scissors drop-shadow-md"
        fill="none"
      >
        <circle cx="18" cy="48" r="7" stroke="#D99057" strokeWidth="3.5" fill="#1C3988" />
        <circle cx="46" cy="48" r="7" stroke="#D99057" strokeWidth="3.5" fill="#1C3988" />
        <path
          d="M22 42L44 12"
          stroke="#FFFFFF"
          strokeWidth="3.5"
          strokeLinecap="round"
        />
        <path
          d="M42 42L20 12"
          stroke="#FFFFFF"
          strokeWidth="3.5"
          strokeLinecap="round"
        />
        <circle cx="32" cy="28" r="2.5" fill="#D99057" />
      </svg>

      {/* شانه */}
      <svg
        viewBox="0 0 64 64"
        className="w-16 h-16 absolute animate-comb drop-shadow-md"
        fill="none"
      >
        <rect x="26" y="8" width="6" height="48" rx="3" fill="#D99057" />
        <path
          d="M32 12H42M32 17H42M32 22H42M32 27H42M32 32H42M32 37H42M32 42H42M32 47H42M32 52H42"
          stroke="#FFFFFF"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
      </svg>
    </div>
  );
}

type ScreenView =
  | 'role_select'
  | 'admin_welcome'
  | 'client_welcome'
  | 'client_app'
  | 'admin_panel';

export default function NobatinoApp() {
  const [view, setView] = useState<ScreenView>('role_select');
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

  // تب‌های محیط مشتری: رزرو نوبت جدید یا نوبت‌های من
  const [clientTab, setClientTab] = useState<'book' | 'my_bookings'>('book');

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

  // حالت تغییر زمان نوبت (Reschedule)
  const [reschedulingBooking, setReschedulingBooking] = useState<BookingItem | null>(null);

  // تب پیگیری نوبت‌های من
  const [lookupPhone, setLookupPhone] = useState('');
  const [searchedPhone, setSearchedPhone] = useState('');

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

      const loadedSettings = settingsRes.data as SalonSettings;
      setSettings(loadedSettings);
      setFormSettings({
        ...loadedSettings,
        salon_phone: loadedSettings.salon_phone || '',
        salon_tagline:
          loadedSettings.salon_tagline ||
          'ارائه‌دهنده خدمات تخصصی اصلاح، استایل مو و پاکسازی پوست با تعیین وقت قبلی',
      });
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

  useEffect(() => {
    if (!selectedDate && upcomingDays.length > 0) {
      const firstOpen = upcomingDays.find((d) => d.isOpen);
      if (firstOpen) setSelectedDate(firstOpen.dateKey);
    }
  }, [upcomingDays, selectedDate]);

  // محاسبه پویای ساعت‌های خالی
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
      (b) =>
        b.booking_date === selectedDate &&
        b.status === 'confirmed' &&
        b.id !== reschedulingBooking?.id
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
  }, [settings, selectedService, selectedDate, bookings, upcomingDays, reschedulingBooking]);

  // ثبت نهایی نوبت (یا جایگزینی در حالت تغییر زمان)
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
      // بررسی سقف ۲ نوبت فعال (در حالت تغییر زمان، نوبت فعلی در حال جایگزینی است)
      const { data: userActiveBookings, error: checkUserErr } = await supabase
        .from('bookings')
        .select('id')
        .eq('customer_phone', cleanPhone)
        .eq('status', 'confirmed')
        .gte('booking_date', toLocalDateKey(new Date()));

      if (checkUserErr) throw checkUserErr;

      const effectiveActiveCount = (userActiveBookings || []).filter(
        (item) => item.id !== reschedulingBooking?.id
      ).length;

      if (effectiveActiveCount >= 2) {
        setBookingError('شما هم‌اکنون ۲ نوبت فعال دارید و امکان ثبت نوبت سوم وجود ندارد.');
        setSubmitting(false);
        return;
      }

      // کنترل تداخل لحظه‌ای در دیتابیس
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
        if (b.id === reschedulingBooking?.id) return false;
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

      // ۱. ابتدا ثبت نوبت جدید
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

      // ۲. فقط پس از ثبت موفق ساعت جدید، لغو خودکار نوبت قبلی در حالت تغییر زمان
      if (reschedulingBooking) {
        await supabase
          .from('bookings')
          .update({ status: 'cancelled' })
          .eq('id', reschedulingBooking.id);
      }

      setLastBooked(inserted as BookingItem);
      setLookupPhone(cleanPhone);
      setSearchedPhone(cleanPhone);
      await fetchAllData();
      setClientStep(4);
    } catch (err: unknown) {
      setBookingError(`خطا در ثبت نوبت: ${extractErrorMessage(err)}`);
    } finally {
      setSubmitting(false);
    }
  };

  // شروع فرآیند تغییر زمان نوبت توسط مشتری
  const handleStartReschedule = (b: BookingItem) => {
    if (getHoursUntil(b.booking_date, b.start_time) < 24) {
      showToastMsg('کمتر از ۲۴ ساعت تا نوبت باقی مانده و امکان تغییر آنلاین وجود ندارد.');
      return;
    }
    const matchedService = services.find((s) => s.id === b.service_id);
    const serviceToUse: ServiceItem = matchedService || {
      id: b.service_id || b.id,
      title: b.service_title,
      price: b.service_price,
      duration_minutes: b.duration_minutes,
      is_active: true,
    };

    setReschedulingBooking(b);
    setSelectedService(serviceToUse);
    setSelectedDate(b.booking_date);
    setSelectedSlot('');
    setCustomerName(b.customer_name);
    setCustomerPhone(b.customer_phone);
    setBookingError('');
    setClientStep(2);
    setClientTab('book');
  };

  // لغو نوبت توسط مشتری (تا ۲۴ ساعت قبل)
  const handleClientCancelBooking = async (b: BookingItem) => {
    if (getHoursUntil(b.booking_date, b.start_time) < 24) {
      showToastMsg('کمتر از ۲۴ ساعت تا نوبت باقی مانده و امکان لغو آنلاین وجود ندارد.');
      return;
    }
    const ok = window.confirm(
      `آیا از لغو نوبت «${b.service_title}» در تاریخ ${formatPersianDate(b.booking_date).full} ساعت ${b.start_time} مطمئن هستید؟`
    );
    if (!ok) return;

    const { error } = await supabase
      .from('bookings')
      .update({ status: 'cancelled' })
      .eq('id', b.id);

    if (!error) {
      showToastMsg('نوبت شما با موفقیت لغو شد.');
      await fetchAllData();
    } else {
      showToastMsg('خطا در لغو نوبت. لطفاً دوباره تلاش کنید.');
    }
  };

  // ورود به پنل مدیریت با PIN
  const handleAdminContinue = () => {
    if (adminUnlocked) {
      setView('admin_panel');
      return;
    }
    setPinInput('');
    setPinError('');
    setShowPinModal(true);
  };

  const handlePinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const expectedPin = normalizeDigits(settings?.admin_pin || '1234');
    const enteredPin = normalizeDigits(pinInput.trim());
    if (enteredPin === expectedPin) {
      setAdminUnlocked(true);
      setShowPinModal(false);
      setView('admin_panel');
    } else {
      setPinError('رمز ورود اشتباه است (پیش‌فرض: 1234)');
    }
  };

  // ذخیره خدمت جدید یا ویرایش‌شده
  const handleSaveService = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = srvTitle.trim();
    const price = Number(normalizeDigits(srvPrice));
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
    const cleanSalonPhone = normalizeDigits((formSettings.salon_phone || '').trim());
    const cleanPin = normalizeDigits(formSettings.admin_pin.trim()) || '1234';

    const { error } = await supabase
      .from('salon_settings')
      .update({
        salon_name: formSettings.salon_name,
        business_type: formSettings.business_type,
        salon_phone: cleanSalonPhone,
        salon_tagline: formSettings.salon_tagline || '',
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
      showToastMsg('تنظیمات سالن با موفقیت ذخیره شد.');
      await fetchAllData();
    } else {
      showToastMsg(`خطا در ذخیره تنظیمات: ${extractErrorMessage(error)}`);
    }
  };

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

  const handleAdminCancelBooking = async (b: BookingItem) => {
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

  // نوبت‌های آینده مشتری در تب «نوبت‌های من»
  const customerUpcomingBookings = useMemo(() => {
    if (!searchedPhone) return [];
    return bookings
      .filter(
        (b) =>
          b.customer_phone === searchedPhone &&
          b.status === 'confirmed' &&
          getHoursUntil(b.booking_date, b.start_time) > -1
      )
      .sort((a, b) => {
        if (a.booking_date !== b.booking_date) {
          return a.booking_date.localeCompare(b.booking_date);
        }
        return timeToMinutes(a.start_time) - timeToMinutes(b.start_time);
      });
  }, [bookings, searchedPhone]);

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center p-6 text-center">
        <div className="w-10 h-10 border-4 border-[#1C3988] border-t-transparent rounded-full animate-spin mb-4" />
        <p className="text-slate-600 font-medium">در حال اتصال به سامانه نوبتینو...</p>
      </div>
    );
  }

  if (dbError) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white rounded-2xl p-6 shadow-sm border border-red-200 text-center">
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
    <div className="min-h-screen flex flex-col items-center justify-center py-4 px-3 sm:py-8">
      {/* پیام کوتاه (Toast) */}
      {toast && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 bg-[#1C3988] text-white text-sm px-4 py-2.5 rounded-xl shadow-lg border border-[#D99057]/50">
          {toast}
        </div>
      )}

      {/* مودال ورود مدیر */}
      {showPinModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={handlePinSubmit}
            className="bg-white rounded-2xl max-w-xs w-full p-6 shadow-xl border-t-4 border-[#D99057]"
          >
            <h3 className="text-lg font-bold text-[#1C3988] mb-1">ورود صاحب کسب‌وکار</h3>
            <p className="text-xs text-slate-500 mb-4">
              رمز ۴ رقمی پنل مدیریت را وارد کنید (پیش‌فرض: 1234)
            </p>
            <input
              type="password"
              inputMode="numeric"
              maxLength={6}
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value)}
              placeholder="••••"
              className="w-full text-center tracking-widest text-xl border border-slate-300 rounded-xl py-2.5 mb-2 focus:outline-none focus:border-[#0067A6]"
              autoFocus
            />
            {pinError && <p className="text-xs text-red-600 mb-3">{pinError}</p>}
            <div className="flex gap-2 mt-3">
              <button
                type="submit"
                className="flex-1 bg-[#1C3988] text-white py-2.5 rounded-xl text-sm font-semibold"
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

      {/* ==================== صفحه ۱: انتخاب نقش (Role Selection) ==================== */}
      {view === 'role_select' && (
        <div
          key="role_select"
          className="w-full max-w-md bg-white rounded-3xl shadow-md border border-slate-200/80 overflow-hidden"
        >
          <div className="h-2 bg-gradient-to-l from-[#1C3988] via-[#0067A6] to-[#D99057]" />
          <div className="p-7 text-center">
            <CrossedScissorsCombEmblem />

            <div className="animate-reveal">
              <span className="inline-block text-xs font-semibold text-[#0067A6] bg-[#0067A6]/10 px-3 py-1 rounded-full mb-2">
                سامانه نوبت‌دهی آنلاین
              </span>
              <h1 className="text-2xl font-extrabold text-[#1C3988] mb-2">نوبتینو</h1>
              <p className="text-sm text-slate-600 mb-7">
                لطفاً نقش خود را برای ادامه انتخاب کنید:
              </p>

              <div className="space-y-3.5 text-right">
                <button
                  onClick={() => setView('client_welcome')}
                  className="w-full p-4 rounded-2xl border-2 border-[#0067A6]/25 hover:border-[#0067A6] bg-[#F7F9FC] hover:bg-[#0067A6]/5 transition flex items-center justify-between group"
                >
                  <div>
                    <div className="text-base font-bold text-[#1C3988] group-hover:text-[#0067A6]">
                      مشتری هستم
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      رزرو وقت جدید، پیگیری، تغییر زمان یا لغو نوبت
                    </div>
                  </div>
                  <span className="w-9 h-9 rounded-xl bg-[#0067A6] text-white flex items-center justify-center font-bold text-sm shrink-0">
                    ←
                  </span>
                </button>

                <button
                  onClick={() => setView('admin_welcome')}
                  className="w-full p-4 rounded-2xl border-2 border-[#D99057]/35 hover:border-[#D99057] bg-[#F7F9FC] hover:bg-[#D99057]/10 transition flex items-center justify-between group"
                >
                  <div>
                    <div className="text-base font-bold text-slate-800">
                      صاحب کسب‌وکار هستم
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      ورود به پنل مدیریت سالن، خدمات و برنامه نوبت‌ها
                    </div>
                  </div>
                  <span className="w-9 h-9 rounded-xl bg-[#D99057] text-white flex items-center justify-center font-bold text-sm shrink-0">
                    ←
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================== صفحه ۲ الف: خوش‌آمدگویی صاحب کسب‌وکار ==================== */}
      {view === 'admin_welcome' && (
        <div
          key="admin_welcome"
          className="w-full max-w-md bg-white rounded-3xl shadow-md border border-slate-200/80 overflow-hidden"
        >
          <div className="h-2 bg-gradient-to-l from-[#1C3988] via-[#0067A6] to-[#D99057]" />
          <div className="p-7 text-center">
            <CrossedScissorsCombEmblem />

            <div className="animate-reveal">
              <span className="inline-block text-xs font-semibold text-[#D99057] bg-[#D99057]/15 px-3 py-1 rounded-full mb-3">
                بخش مدیریت سالن
              </span>
              <h1 className="text-xl font-extrabold text-[#1C3988] leading-relaxed mb-3">
                به سامانه مدیریت نوبتینو خوش آمدید
              </h1>
              <p className="text-xs text-slate-600 leading-6 bg-[#F7F9FC] p-4 rounded-2xl border border-slate-200/70 mb-6">
                در این بخش می‌توانید لیست خدمات و تعرفه‌ها، ساعات کاری و مرخصی‌ها را تنظیم کنید و برنامه نوبت‌های مشتریان را به‌صورت لحظه‌ای مدیریت نمایید.
              </p>

              <button
                onClick={handleAdminContinue}
                className="w-full py-3.5 rounded-2xl bg-[#1C3988] hover:bg-[#0067A6] text-white text-sm font-bold shadow-sm transition mb-3"
              >
                ادامه و ورود به محیط مدیریت
              </button>

              <button
                onClick={() => setView('role_select')}
                className="text-xs text-slate-500 hover:text-slate-700 py-1"
              >
                بازگشت به انتخاب نقش
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== صفحه ۲ ب: خوش‌آمدگویی مشتری (معرفی سالن) ==================== */}
      {view === 'client_welcome' && (
        <div
          key="client_welcome"
          className="w-full max-w-md bg-white rounded-3xl shadow-md border border-slate-200/80 overflow-hidden"
        >
          <div className="h-2 bg-gradient-to-l from-[#1C3988] via-[#0067A6] to-[#D99057]" />
          <div className="p-7 text-center">
            <CrossedScissorsCombEmblem />

            <div className="animate-reveal">
              <span className="inline-block text-xs font-semibold text-[#0067A6] bg-[#0067A6]/10 px-3 py-1 rounded-full mb-3">
                {businessLabel}
              </span>
              <h1 className="text-xl font-extrabold text-[#1C3988] leading-relaxed mb-3">
                به سیستم نوبت‌دهی اتوماتیک{' '}
                <span className="text-[#D99057]">
                  {settings?.salon_name || 'نوبتینو'}
                </span>{' '}
                خوش آمدید
              </h1>
              <p className="text-xs text-slate-600 leading-6 bg-[#F7F9FC] p-4 rounded-2xl border border-slate-200/70 mb-6 whitespace-pre-line">
                {settings?.salon_tagline ||
                  'ارائه‌دهنده خدمات تخصصی اصلاح، استایل مو و پاکسازی پوست با تعیین وقت قبلی'}
              </p>

              <button
                onClick={() => {
                  setClientTab('book');
                  setClientStep(1);
                  setReschedulingBooking(null);
                  setView('client_app');
                }}
                className="w-full py-3.5 rounded-2xl bg-[#D99057] hover:opacity-95 text-white text-sm font-bold shadow-sm transition mb-3"
              >
                ادامه و ورود به بخش نوبت‌دهی
              </button>

              <button
                onClick={() => setView('role_select')}
                className="text-xs text-slate-500 hover:text-slate-700 py-1"
              >
                بازگشت به صفحه اول
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== صفحه ۳ الف: محیط اختصاصی مشتری ==================== */}
      {view === 'client_app' && (
        <div className="w-full max-w-md bg-white rounded-2xl shadow-sm border border-slate-200/80 overflow-hidden">
          {/* هدر مشتری (بدون دکمه پنل مدیریت + دکمه کوچک صفحه اول) */}
          <header className="bg-[#1C3988] text-white p-5 border-b-4 border-[#D99057]">
            <div className="flex items-center justify-between gap-2">
              <div>
                <span className="inline-block text-[11px] bg-white/15 text-white px-2.5 py-0.5 rounded-full mb-1">
                  {businessLabel}
                </span>
                <h1 className="text-base font-bold leading-snug">
                  {settings?.salon_name || 'نوبتینو'}
                </h1>
              </div>
              <button
                onClick={() => {
                  setReschedulingBooking(null);
                  setView('role_select');
                }}
                className="text-[11px] bg-white/10 hover:bg-white/20 text-white/90 transition px-2.5 py-1.5 rounded-lg shrink-0"
              >
                صفحه اول
              </button>
            </div>
          </header>

          {/* دو تب ساده بالای صفحه مشتری */}
          <nav className="grid grid-cols-2 border-b border-slate-200 bg-[#F7F9FC] text-xs font-bold">
            <button
              onClick={() => {
                setClientTab('book');
                if (!reschedulingBooking && clientStep === 4) {
                  setClientStep(1);
                }
              }}
              className={`py-3.5 border-b-2 transition ${
                clientTab === 'book'
                  ? 'border-[#1C3988] text-[#1C3988] bg-white'
                  : 'border-transparent text-slate-500'
              }`}
            >
              رزرو نوبت جدید
            </button>
            <button
              onClick={() => setClientTab('my_bookings')}
              className={`py-3.5 border-b-2 transition ${
                clientTab === 'my_bookings'
                  ? 'border-[#1C3988] text-[#1C3988] bg-white'
                  : 'border-transparent text-slate-500'
              }`}
            >
              نوبت‌های من (لغو و تغییر)
            </button>
          </nav>

          {/* تب اول: رزرو نوبت جدید / تغییر زمان */}
          {clientTab === 'book' && (
            <main className="p-5">
              {/* بنر حالت تغییر زمان نوبت */}
              {reschedulingBooking && clientStep < 4 && (
                <div className="bg-amber-50 border border-amber-300 rounded-xl p-3 mb-4 text-xs text-amber-950">
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="font-bold text-[#1C3988]">
                      در حال تغییر زمان نوبت
                    </span>
                    <button
                      onClick={() => {
                        setReschedulingBooking(null);
                        setClientStep(1);
                        setSelectedSlot('');
                        setClientTab('my_bookings');
                      }}
                      className="text-[11px] text-red-600 underline font-semibold"
                    >
                      انصراف
                    </button>
                  </div>
                  <p className="text-[11px] leading-5">
                    نوبت فعلی شما ({reschedulingBooking.service_title} —{' '}
                    {formatPersianDate(reschedulingBooking.booking_date).dayMonth} ساعت{' '}
                    {reschedulingBooking.start_time}) تا زمان تأیید نهایی ساعت جدید حفظ می‌شود.
                  </p>
                </div>
              )}

              {/* نوار مراحل رزرو */}
              {clientStep < 4 && (
                <div className="flex items-center justify-between text-xs text-slate-500 mb-5 pb-3 border-b border-slate-100">
                  <span className={clientStep === 1 ? 'text-[#1C3988] font-bold' : ''}>
                    ۱. انتخاب خدمت
                  </span>
                  <span>←</span>
                  <span className={clientStep === 2 ? 'text-[#1C3988] font-bold' : ''}>
                    ۲. روز و ساعت
                  </span>
                  <span>←</span>
                  <span className={clientStep === 3 ? 'text-[#1C3988] font-bold' : ''}>
                    ۳. تأیید نهایی
                  </span>
                </div>
              )}

              {/* مرحله ۱: منوی خدمات */}
              {clientStep === 1 && (
                <div>
                  <h2 className="text-base font-bold text-slate-800 mb-3">
                    خدمت مورد نظر خود را انتخاب کنید
                  </h2>
                  {services.length === 0 ? (
                    <div className="text-center py-10 bg-[#F7F9FC] rounded-xl p-4">
                      <p className="text-sm text-slate-500">
                        صاحب سالن هنوز منوی خدمات خود را تکمیل نکرده است. لطفاً بعداً سر بزنید.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {services.map((srv) => (
                        <div
                          key={srv.id}
                          className="p-4 rounded-xl border border-slate-200 hover:border-[#0067A6] bg-[#F7F9FC]/60 transition flex items-center justify-between gap-3"
                        >
                          <div>
                            <h3 className="font-bold text-slate-800 text-sm">{srv.title}</h3>
                            <div className="flex items-center gap-3 mt-1.5 text-xs text-slate-500">
                              <span>⏱ {formatDuration(srv.duration_minutes)}</span>
                              <span className="text-[#0067A6] font-semibold">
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
                            className="px-4 py-2 rounded-xl bg-[#1C3988] hover:bg-[#0067A6] text-white text-xs font-semibold shrink-0 transition"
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
                  <div className="flex items-center justify-between bg-[#F7F9FC] p-3 rounded-xl mb-4">
                    <div className="text-xs">
                      <span className="text-slate-500">خدمت: </span>
                      <strong className="text-[#1C3988]">{selectedService.title}</strong>
                      <span className="text-slate-500 mr-2">
                        ({formatDuration(selectedService.duration_minutes)})
                      </span>
                    </div>
                    {!reschedulingBooking && (
                      <button
                        onClick={() => setClientStep(1)}
                        className="text-xs text-[#0067A6] font-medium"
                      >
                        تغییر
                      </button>
                    )}
                  </div>

                  <h3 className="text-sm font-bold text-slate-800 mb-2">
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
                          className={`min-w-[84px] p-2.5 rounded-xl border text-center shrink-0 transition ${
                            !day.isOpen
                              ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed opacity-60'
                              : isSelected
                              ? 'bg-[#1C3988] text-white border-[#1C3988] shadow-sm'
                              : 'bg-white text-slate-700 border-slate-200 hover:border-[#0067A6]'
                          }`}
                        >
                          <div className="text-[11px] opacity-80">{pDate.weekday}</div>
                          <div className="text-xs font-bold mt-1">{pDate.dayMonth}</div>
                          {!day.isOpen && <div className="text-[10px] mt-0.5">تعطیل</div>}
                        </button>
                      );
                    })}
                  </div>

                  <h3 className="text-sm font-bold text-slate-800 mb-2">
                    ساعت‌های آزاد برای{' '}
                    {selectedDate ? formatPersianDate(selectedDate).full : ''}
                  </h3>

                  {availableSlots.length === 0 ? (
                    <div className="bg-[#F7F9FC] rounded-xl p-6 text-center text-sm text-slate-500">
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
                            className={`py-2.5 rounded-xl text-sm font-semibold border transition ${
                              active
                                ? 'bg-[#0067A6] text-white border-[#0067A6]'
                                : 'bg-[#F7F9FC] text-slate-700 border-slate-200 hover:border-[#0067A6]'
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
                      onClick={() => {
                        if (reschedulingBooking) {
                          setReschedulingBooking(null);
                          setClientStep(1);
                          setClientTab('my_bookings');
                        } else {
                          setClientStep(1);
                        }
                      }}
                      className="px-4 py-3 rounded-xl bg-slate-100 text-slate-600 text-sm font-medium"
                    >
                      بازگشت
                    </button>
                    <button
                      disabled={!selectedSlot}
                      onClick={() => {
                        setBookingError('');
                        setClientStep(3);
                      }}
                      className="flex-1 py-3 rounded-xl bg-[#D99057] disabled:bg-slate-300 text-white text-sm font-bold transition"
                    >
                      تأیید ساعت و ادامه
                    </button>
                  </div>
                </div>
              )}

              {/* مرحله ۳: ثبت یا تأیید مشخصات مشتری */}
              {clientStep === 3 && selectedService && selectedSlot && (
                <form onSubmit={handleConfirmBooking}>
                  <div className="bg-[#F7F9FC] p-4 rounded-xl border border-slate-200/80 mb-4 space-y-1.5 text-xs">
                    <div className="flex justify-between">
                      <span className="text-slate-500">خدمت:</span>
                      <strong className="text-slate-800">{selectedService.title}</strong>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">تاریخ جدید:</span>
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
                    <div className="flex justify-between">
                      <span className="text-slate-500">هزینه:</span>
                      <strong className="text-slate-800">
                        {formatPrice(selectedService.price)}
                      </strong>
                    </div>
                  </div>

                  <div className="space-y-3 mb-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        نام و نام خانوادگی
                      </label>
                      <input
                        type="text"
                        value={customerName}
                        onChange={(e) => setCustomerName(e.target.value)}
                        placeholder="مثلاً: علی رضایی"
                        disabled={Boolean(reschedulingBooking)}
                        className="w-full border border-slate-300 disabled:bg-slate-100 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#0067A6]"
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        شماره موبایل (۱۱ رقم)
                      </label>
                      <input
                        type="tel"
                        dir="ltr"
                        value={customerPhone}
                        onChange={(e) => setCustomerPhone(e.target.value)}
                        placeholder="09123456789"
                        disabled={Boolean(reschedulingBooking)}
                        className="w-full border border-slate-300 disabled:bg-slate-100 rounded-xl px-3.5 py-2.5 text-sm text-left focus:outline-none focus:border-[#0067A6]"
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
                      className="px-4 py-3 rounded-xl bg-slate-100 text-slate-600 text-sm font-medium"
                    >
                      بازگشت
                    </button>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="flex-1 py-3 rounded-xl bg-[#D99057] hover:opacity-95 text-white text-sm font-bold transition"
                    >
                      {submitting
                        ? 'در حال ثبت...'
                        : reschedulingBooking
                        ? 'تأیید ساعت جدید و جایگزینی'
                        : 'ثبت نهایی نوبت'}
                    </button>
                  </div>
                </form>
              )}

              {/* مرحله ۴: پیام موفقیت نهایی */}
              {clientStep === 4 && lastBooked && (
                <div className="text-center py-4">
                  <div className="w-14 h-14 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center text-2xl mx-auto mb-3 font-bold">
                    ✓
                  </div>
                  <h2 className="text-lg font-bold text-slate-800 mb-1">
                    {reschedulingBooking
                      ? 'زمان نوبت شما با موفقیت تغییر یافت!'
                      : 'نوبت شما با موفقیت ثبت شد!'}
                  </h2>
                  <p className="text-xs text-slate-500 mb-5">
                    {reschedulingBooking
                      ? 'نوبت قبلی به‌طور خودکار لغو شد و ساعت جدید جایگزین گردید.'
                      : 'اطلاعات رزرو شما در سامانه ثبت گردید.'}
                  </p>

                  <div className="bg-[#F7F9FC] rounded-xl p-4 text-right space-y-2 text-xs border border-slate-200 mb-5">
                    <div className="flex justify-between">
                      <span className="text-slate-500">مشتری:</span>
                      <strong>{lastBooked.customer_name}</strong>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">خدمت:</span>
                      <strong>{lastBooked.service_title}</strong>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">تاریخ:</span>
                      <strong>{formatPersianDate(lastBooked.booking_date).full}</strong>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">ساعت حضور:</span>
                      <strong className="text-[#1C3988]">
                        {lastBooked.start_time} تا {lastBooked.end_time}
                      </strong>
                    </div>
                  </div>

                  <button
                    onClick={() => {
                      setReschedulingBooking(null);
                      setClientStep(1);
                      setSelectedService(null);
                      setSelectedSlot('');
                    }}
                    className="w-full py-3 rounded-xl bg-[#1C3988] text-white text-sm font-semibold"
                  >
                    بازگشت به منوی خدمات
                  </button>
                </div>
              )}
            </main>
          )}

          {/* تب دوم: نوبت‌های من (لغو و تغییر تا ۲۴ ساعت قبل) */}
          {clientTab === 'my_bookings' && (
            <main className="p-5">
              <h2 className="text-sm font-bold text-slate-800 mb-1">
                پیگیری، تغییر زمان یا لغو نوبت
              </h2>
              <p className="text-xs text-slate-500 mb-4">
                شماره موبایلی که با آن نوبت گرفته‌اید را وارد کنید:
              </p>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const clean = normalizeDigits(lookupPhone.trim());
                  if (!/^09\d{9}$/.test(clean)) {
                    showToastMsg('لطفاً شماره موبایل ۱۱ رقمی معتبر وارد کنید.');
                    return;
                  }
                  setSearchedPhone(clean);
                }}
                className="flex gap-2 mb-5"
              >
                <input
                  type="tel"
                  dir="ltr"
                  value={lookupPhone}
                  onChange={(e) => setLookupPhone(e.target.value)}
                  placeholder="09123456789"
                  className="flex-1 border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm text-left focus:outline-none focus:border-[#0067A6]"
                />
                <button
                  type="submit"
                  className="px-4 py-2.5 rounded-xl bg-[#1C3988] text-white text-xs font-bold shrink-0"
                >
                  جست‌وجو
                </button>
              </form>

              {searchedPhone && (
                <div>
                  {customerUpcomingBookings.length === 0 ? (
                    <div className="bg-[#F7F9FC] rounded-xl p-6 text-center text-xs text-slate-500 border border-slate-200/70">
                      هیچ نوبت فعالی برای شماره{' '}
                      <span dir="ltr" className="font-bold text-slate-700">
                        {searchedPhone}
                      </span>{' '}
                      یافت نشد.
                    </div>
                  ) : (
                    <div className="space-y-3.5">
                      {customerUpcomingBookings.map((b) => {
                        const hoursLeft = getHoursUntil(b.booking_date, b.start_time);
                        const canModify = hoursLeft >= 24;
                        return (
                          <div
                            key={b.id}
                            className="p-4 rounded-2xl border border-slate-200 bg-[#F7F9FC]/70 space-y-3"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <h3 className="text-sm font-bold text-[#1C3988]">
                                  {b.service_title}
                                </h3>
                                <p className="text-xs text-slate-600 mt-1">
                                  {formatPersianDate(b.booking_date).full} • ساعت{' '}
                                  <strong>{b.start_time}</strong> تا {b.end_time}
                                </p>
                              </div>
                              <span
                                className={`text-[10px] px-2 py-1 rounded-lg font-semibold shrink-0 ${
                                  canModify
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : 'bg-amber-100 text-amber-800'
                                }`}
                              >
                                {canModify ? 'قابل تغییر / لغو' : 'کمتر از ۲۴ ساعت'}
                              </span>
                            </div>

                            {canModify ? (
                              <div className="grid grid-cols-2 gap-2 pt-1">
                                <button
                                  onClick={() => handleStartReschedule(b)}
                                  className="py-2 rounded-xl bg-[#0067A6] text-white text-xs font-bold hover:opacity-95 transition"
                                >
                                  تغییر زمان نوبت
                                </button>
                                <button
                                  onClick={() => handleClientCancelBooking(b)}
                                  className="py-2 rounded-xl bg-red-50 text-red-600 border border-red-200 text-xs font-bold hover:bg-red-100 transition"
                                >
                                  لغو نوبت
                                </button>
                              </div>
                            ) : (
                              <div className="bg-amber-50/90 border border-amber-200 rounded-xl p-3 text-[11px] text-amber-950 space-y-2">
                                <p className="leading-5">
                                  کمتر از ۲۴ ساعت تا زمان نوبت باقی مانده و امکان لغو یا تغییر آنلاین وجود ندارد. برای هماهنگی با سالن تماس بگیرید:
                                </p>
                                {settings?.salon_phone ? (
                                  <a
                                    href={`tel:${settings.salon_phone}`}
                                    className="block w-full text-center py-2.5 rounded-xl bg-[#1C3988] text-white font-bold text-xs"
                                  >
                                    تماس مستقیم با سالن ({settings.salon_phone})
                                  </a>
                                ) : (
                                  <p className="text-[10px] text-slate-500">
                                    (شماره تماس سالن هنوز در تنظیمات ثبت نشده است)
                                  </p>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </main>
          )}
        </div>
      )}

      {/* ==================== صفحه ۳ ب: پنل مدیریت صاحب کسب‌وکار ==================== */}
      {view === 'admin_panel' && (
        <div className="w-full max-w-md bg-white rounded-2xl shadow-sm border border-slate-200/80 overflow-hidden">
          <header className="bg-[#1C3988] text-white p-5 border-b-4 border-[#D99057]">
            <div className="flex items-center justify-between gap-2">
              <div>
                <span className="inline-block text-[11px] bg-[#D99057] text-white px-2.5 py-0.5 rounded-full mb-1 font-semibold">
                  پنل مدیریت • {businessLabel}
                </span>
                <h1 className="text-base font-bold leading-snug">
                  {settings?.salon_name || 'نوبتینو'}
                </h1>
              </div>
              <button
                onClick={() => setView('role_select')}
                className="text-xs bg-white/15 hover:bg-white/25 transition px-3 py-2 rounded-xl font-medium shrink-0"
              >
                صفحه اول
              </button>
            </div>
          </header>

          {settings?.admin_pin === '1234' && (
            <div className="bg-amber-50 border-b border-amber-200 px-4 py-2.5 flex items-center justify-between gap-2 text-[11px] text-amber-900">
              <span>
                یادآوری امنیتی: رمز پیش‌فرض (<strong>1234</strong>) فعال است؛ آن را تغییر دهید.
              </span>
              <button
                onClick={() => setAdminTab('settings')}
                className="underline font-bold text-[#1C3988] shrink-0"
              >
                تغییر رمز
              </button>
            </div>
          )}

          {/* تب‌های مدیریت */}
          <nav className="grid grid-cols-3 border-b border-slate-200 bg-[#F7F9FC] text-xs font-semibold">
            <button
              onClick={() => setAdminTab('bookings')}
              className={`py-3 border-b-2 transition ${
                adminTab === 'bookings'
                  ? 'border-[#1C3988] text-[#1C3988] bg-white'
                  : 'border-transparent text-slate-500'
              }`}
            >
              نوبت‌ها ({adminDayBookings.length})
            </button>
            <button
              onClick={() => setAdminTab('services')}
              className={`py-3 border-b-2 transition ${
                adminTab === 'services'
                  ? 'border-[#1C3988] text-[#1C3988] bg-white'
                  : 'border-transparent text-slate-500'
              }`}
            >
              خدمات ({services.length})
            </button>
            <button
              onClick={() => setAdminTab('settings')}
              className={`py-3 border-b-2 transition ${
                adminTab === 'settings'
                  ? 'border-[#1C3988] text-[#1C3988] bg-white'
                  : 'border-transparent text-slate-500'
              }`}
            >
              تنظیمات سالن
            </button>
          </nav>

          <div className="p-5">
            {/* تب ۱: لیست نوبت‌ها */}
            {adminTab === 'bookings' && (
              <div>
                <div className="flex items-center justify-between gap-2 mb-4">
                  <label className="text-xs font-bold text-slate-700">انتخاب تاریخ:</label>
                  <input
                    type="date"
                    value={adminDateFilter}
                    onChange={(e) => setAdminDateFilter(e.target.value)}
                    className="border border-slate-300 rounded-xl px-3 py-1.5 text-xs"
                  />
                </div>

                <p className="text-xs text-[#0067A6] font-semibold mb-3">
                  {formatPersianDate(adminDateFilter).full}
                </p>

                {adminDayBookings.length === 0 ? (
                  <div className="bg-[#F7F9FC] rounded-xl p-8 text-center text-xs text-slate-500">
                    برای این تاریخ هیچ نوبت ثبت‌شده‌ای وجود ندارد.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {adminDayBookings.map((b) => (
                      <div
                        key={b.id}
                        className="p-3.5 rounded-xl border border-slate-200 bg-[#F7F9FC]/60 flex items-center justify-between gap-2"
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold bg-[#1C3988] text-white px-2.5 py-0.5 rounded-lg">
                              {b.start_time} تا {b.end_time}
                            </span>
                            <span className="text-xs font-bold text-slate-800">
                              {b.customer_name}
                            </span>
                          </div>
                          <div className="text-xs text-slate-600 mt-1.5">
                            {b.service_title} •{' '}
                            <a
                              href={`tel:${b.customer_phone}`}
                              className="text-[#0067A6] underline"
                            >
                              {b.customer_phone}
                            </a>
                          </div>
                        </div>
                        <button
                          onClick={() => handleAdminCancelBooking(b)}
                          className="text-[11px] text-red-600 hover:bg-red-50 px-2.5 py-1.5 rounded-lg border border-red-200"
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
                  <h2 className="text-sm font-bold text-slate-800">لیست خدمات سالن</h2>
                  <button
                    onClick={() => {
                      setEditingService(null);
                      setSrvTitle('');
                      setSrvPrice('');
                      setSrvDuration(30);
                      setShowServiceForm(true);
                    }}
                    className="px-3.5 py-2 rounded-xl bg-[#D99057] text-white text-xs font-bold"
                  >
                    + افزودن خدمت
                  </button>
                </div>

                {showServiceForm && (
                  <form
                    onSubmit={handleSaveService}
                    className="bg-[#F7F9FC] p-4 rounded-xl border border-slate-200 mb-4 space-y-3"
                  >
                    <h3 className="text-xs font-bold text-[#1C3988]">
                      {editingService ? 'ویرایش خدمت' : 'تعریف خدمت جدید'}
                    </h3>
                    <input
                      type="text"
                      placeholder="نام خدمت (مثلاً: اصلاح مو و استایل)"
                      value={srvTitle}
                      onChange={(e) => setSrvTitle(e.target.value)}
                      className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs bg-white"
                      required
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        inputMode="numeric"
                        placeholder="قیمت به تومان"
                        value={srvPrice}
                        onChange={(e) => setSrvPrice(e.target.value)}
                        className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs bg-white"
                        required
                      />
                      <select
                        value={srvDuration}
                        onChange={(e) => setSrvDuration(Number(e.target.value))}
                        className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs bg-white"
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
                        className="flex-1 py-2 rounded-xl bg-[#1C3988] text-white text-xs font-bold"
                      >
                        ذخیره
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowServiceForm(false)}
                        className="px-3 py-2 rounded-xl bg-slate-200 text-slate-700 text-xs"
                      >
                        انصراف
                      </button>
                    </div>
                  </form>
                )}

                {services.length === 0 ? (
                  <div className="bg-[#F7F9FC] rounded-xl p-6 text-center text-xs text-slate-500">
                    هنوز خدمتی ثبت نشده است. با دکمه «+ افزودن خدمت» اولین خدمت سالن را وارد کنید.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {services.map((srv) => (
                      <div
                        key={srv.id}
                        className="p-3.5 rounded-xl border border-slate-200 flex items-center justify-between gap-2"
                      >
                        <div>
                          <div className="text-xs font-bold text-slate-800">{srv.title}</div>
                          <div className="text-[11px] text-slate-500 mt-1">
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
                            className="px-2.5 py-1.5 rounded-lg bg-slate-100 text-[#0067A6] text-[11px] font-medium"
                          >
                            ویرایش
                          </button>
                          <button
                            onClick={() => handleDeleteService(srv)}
                            className="px-2.5 py-1.5 rounded-lg bg-red-50 text-red-600 text-[11px] font-medium"
                          >
                            حذف
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* تب ۳: تنظیمات سالن */}
            {adminTab === 'settings' && formSettings && (
              <form onSubmit={handleSaveSettings} className="space-y-4 text-xs">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">نوع کسب‌وکار</label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setFormSettings({ ...formSettings, business_type: 'female' })
                      }
                      className={`py-2.5 rounded-xl border font-semibold ${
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
                      className={`py-2.5 rounded-xl border font-semibold ${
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
                  <label className="block font-bold text-slate-700 mb-1">
                    نام سالن / پیرایشگاه
                  </label>
                  <input
                    type="text"
                    value={formSettings.salon_name}
                    onChange={(e) =>
                      setFormSettings({ ...formSettings, salon_name: e.target.value })
                    }
                    className="w-full border border-slate-300 rounded-xl px-3 py-2"
                    required
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    شماره تماس سالن (برای دکمه تماس مشتریان)
                  </label>
                  <input
                    type="tel"
                    dir="ltr"
                    placeholder="09123456789 یا 02188000000"
                    value={formSettings.salon_phone || ''}
                    onChange={(e) =>
                      setFormSettings({ ...formSettings, salon_phone: e.target.value })
                    }
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-left"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    معرفی کوتاه سالن (نمایش در صفحه خوش‌آمدگویی مشتری)
                  </label>
                  <textarea
                    rows={2}
                    placeholder="مثلاً: ارائه‌دهنده خدمات تخصصی اصلاح، استایل مو و پاکسازی پوست با تعیین وقت قبلی"
                    value={formSettings.salon_tagline || ''}
                    onChange={(e) =>
                      setFormSettings({ ...formSettings, salon_tagline: e.target.value })
                    }
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 leading-5"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1.5">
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
                    <label className="block font-bold text-slate-700 mb-1">شروع کار</label>
                    <select
                      value={formSettings.start_time}
                      onChange={(e) =>
                        setFormSettings({ ...formSettings, start_time: e.target.value })
                      }
                      className="w-full border border-slate-300 rounded-xl px-2.5 py-2"
                    >
                      {halfHourOptions.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">پایان کار</label>
                    <select
                      value={formSettings.end_time}
                      onChange={(e) =>
                        setFormSettings({ ...formSettings, end_time: e.target.value })
                      }
                      className="w-full border border-slate-300 rounded-xl px-2.5 py-2"
                    >
                      {halfHourOptions.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-[#F7F9FC] border border-slate-200">
                  <div className="flex items-center justify-between mb-2">
                    <span className="font-bold text-slate-700">ساعت استراحت بین روز</span>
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
                        className="border border-slate-300 rounded-xl px-2 py-1.5 bg-white"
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
                        className="border border-slate-300 rounded-xl px-2 py-1.5 bg-white"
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

                <div className="p-3 rounded-xl bg-[#F7F9FC] border border-slate-200 space-y-2">
                  <label className="block font-bold text-slate-700">
                    ثبت مرخصی / بستن یک روز خاص
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="date"
                      value={leaveDateInput}
                      onChange={(e) => setLeaveDateInput(e.target.value)}
                      className="flex-1 border border-slate-300 rounded-xl px-2.5 py-1.5 bg-white"
                    />
                    <button
                      type="button"
                      onClick={() => handleToggleClosedDate(leaveDateInput)}
                      className="px-3 py-1.5 rounded-xl bg-slate-800 text-white font-medium"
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
                  <label className="block font-bold text-slate-700 mb-1">
                    رمز عبور پنل مدیریت (PIN)
                  </label>
                  <input
                    type="text"
                    maxLength={6}
                    value={formSettings.admin_pin}
                    onChange={(e) =>
                      setFormSettings({ ...formSettings, admin_pin: e.target.value })
                    }
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-left"
                    dir="ltr"
                  />
                </div>

                <button
                  type="submit"
                  className="w-full py-3 rounded-xl bg-[#1C3988] text-white font-bold text-sm"
                >
                  ذخیره تنظیمات سالن
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}