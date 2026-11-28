import { useState } from 'react';
import { ComplaintMapView } from './components/ComplaintMapView.tsx';
import { DatabaseConnectionView } from './components/DatabaseConnectionView.tsx';
import { DashboardView } from './components/DashboardView.tsx';
import { Header, type ActiveTab } from './components/Header.tsx';
import { SubmitComplaintView } from './components/SubmitComplaintView.tsx';
import { TrackComplaintView } from './components/TrackComplaintView.tsx';
import type { ComplaintRecord } from './types/complaint.ts';

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('submit');
  const [trackTargetNumber, setTrackTargetNumber] = useState<string>('');
  const [recentNumbers, setRecentNumbers] = useState<string[]>([]);
  const [mapRefreshTrigger, setMapRefreshTrigger] = useState<number>(0);
  // Authority Bearer token kept strictly in React memory (never persisted in localStorage)
  const [authorityToken, setAuthorityToken] = useState<string | null>(null);

  const handleComplaintSubmitted = (complaint: ComplaintRecord) => {
    setRecentNumbers((prev) => [complaint.complaint_number, ...prev]);
    setMapRefreshTrigger((prev) => prev + 1);
  };

  const handleNavigateToTrack = (complaintNumber: string) => {
    setTrackTargetNumber(complaintNumber);
    setActiveTab('track');
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <Header activeTab={activeTab} onSelectTab={setActiveTab} />

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
        {activeTab === 'submit' && (
          <SubmitComplaintView
            onSubmitted={handleComplaintSubmitted}
            onTrackNumber={handleNavigateToTrack}
          />
        )}

        {activeTab === 'map' && (
          <ComplaintMapView
            onTrackComplaint={handleNavigateToTrack}
            refreshTrigger={mapRefreshTrigger}
          />
        )}

        {activeTab === 'track' && (
          <TrackComplaintView
            initialComplaintNumber={trackTargetNumber}
            recentNumbers={recentNumbers}
          />
        )}

        {activeTab === 'dashboard' && (
          <DashboardView
            authorityToken={authorityToken}
            onSetAuthorityToken={setAuthorityToken}
          />
        )}

        {activeTab === 'database' && <DatabaseConnectionView />}
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-col gap-2 px-4 py-5 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <div className="flex items-center gap-2">
            <span className="inline-flex h-6 w-6 items-center justify-center overflow-hidden rounded-full bg-white shrink-0">
              <img
                src="/src/assets/images/governmentwater_logo_1795830601664.jpg"
                alt=""
                aria-hidden="true"
                referrerPolicy="no-referrer"
                className="h-full w-full scale-125 object-contain"
              />
            </span>
            <p>GovernmentWater · Municipal &amp; Rural Water Grievance Registry</p>
          </div>
          <p>Existing schema preserved: public.complaints</p>
        </div>
      </footer>
    </div>
  );
}
