import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

export const supabase = createClient(supabaseUrl, supabaseAnonKey);

export interface SalonSettings {
  id: number;
  salon_name: string;
  business_type: 'female' | 'male';
  salon_phone?: string;
  salon_tagline?: string;
  work_days: number[];
  start_time: string;
  end_time: string;
  has_break: boolean;
  break_start: string;
  break_end: string;
  closed_dates: string[];
  admin_pin: string;
}

export interface ServiceItem {
  id: string;
  title: string;
  price: number;
  duration_minutes: number;
  is_active: boolean;
}

export interface BookingItem {
  id: string;
  service_id: string | null;
  service_title: string;
  service_price: number;
  duration_minutes: number;
  booking_date: string;
  start_time: string;
  end_time: string;
  customer_name: string;
  customer_phone: string;
  status: 'confirmed' | 'cancelled';
}