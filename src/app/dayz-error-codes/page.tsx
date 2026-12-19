import { Metadata } from 'next';
import { DayzErrorCodesClient } from '@/components/error-codes/DayzErrorCodesClient';
import './errors.css';

export const metadata: Metadata = {
  title: 'DayZ Error Codes', alternates: { canonical: '/dayz-error-codes' },
  description:
    'Search and troubleshoot DayZ warning and error codes with causes, recommended fixes, and documentation confidence levels.'
};

export default function DayzErrorCodesPage() {
  return (
    <div className="error-page" data-page-design="errors">
      <div className="v2-shell">
        <DayzErrorCodesClient />
      </div>
    </div>
  );
}
