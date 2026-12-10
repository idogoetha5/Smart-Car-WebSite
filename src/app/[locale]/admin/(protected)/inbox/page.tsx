import WhatsAppConversationList from '@/components/admin/WhatsAppConversationList';
import { MessageCircle } from 'lucide-react';
export default function AdminInboxPage() {
  return <div className="grid grid-cols-[minmax(0,1fr)] w-full max-w-full min-w-0 overflow-hidden h-[calc(100dvh-8.75rem-env(safe-area-inset-bottom))] min-h-0 bg-[#edf3f0] lg:h-dvh lg:grid-cols-[minmax(300px,380px)_minmax(0,1fr)]" dir="rtl">
    <WhatsAppConversationList />
    <div className="hidden lg:flex flex-col items-center justify-center gap-4 text-[#467068] border-s border-[#dce8e4]"><div className="grid h-20 w-20 place-items-center rounded-3xl bg-[#d9eae4]"><MessageCircle className="h-10 w-10" /></div><h2 className="text-xl font-bold">SmartCar • וואטסאפ</h2><p className="text-sm">בחרו שיחה כדי להתחיל</p></div>
  </div>;
}
