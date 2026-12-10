import type { Metadata } from 'next';

// A customer signing flow is not a public landing page.
export const metadata: Metadata = { robots: { index: false, follow: false }, title: 'SmartCar' };

export default function InspectionSignLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
