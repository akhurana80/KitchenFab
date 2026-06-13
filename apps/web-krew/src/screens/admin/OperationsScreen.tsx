import { useState, useEffect, useCallback } from 'react';
import { api } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../components/Toast';
import { TableSkeleton } from '../../components/Skeleton';
import { fmt, timeAgo } from '../../utils/format';
import { MapPin, Star, Bell, Wallet, RefreshCw } from '../../components/icons';

// ── Types ─────────────────────────────────────────────────────────────────────

type Zone = {
  id: string;
  name: string;
  city: string;
  sla_minutes: number;
  surge_multiplier: string;
};

type Offer = {
  id: string;
  code: string;
  title: string;
  discount_type: string;
  discount_value: number;
};

type Campaign = {
  id: string;
  name: string;
  channel: string;
  budget_paise: number;
  status: string;
};

type Payout = {
  id: string;
  amount_paise: number;
  method: string;
  status: string;
  phone: string | null;
  role: string;
  created_at: string;
};

type PayoutFilterTab = 'all' | 'pending' | 'approved' | 'paid' | 'rejected';
type MainTab = 'zones' | 'offers' | 'campaigns' | 'payouts';

// ── Badges ────────────────────────────────────────────────────────────────────

function PayoutStatusBadge({ status }: { status: string }) {
  const map: Record<string, string> = {
    pending:  'badge-warning',
    approved: 'badge-info',
    paid:     'badge-success',
    rejected: 'badge-danger',
  };
  return <span className={map[status] ?? 'badge-neutral'}>{status}</span>;
}

function CampaignStatusBadge({ status }: { status: string }) {
  const map: Record<string, string> = {
    active:   'badge-success',
    paused:   'badge-warning',
    ended:    'badge-neutral',
    draft:    'badge-neutral',
  };
  return <span className={map[status] ?? 'badge-neutral'}>{status}</span>;
}

function ChannelBadge({ channel }: { channel: string }) {
  const map: Record<string, string> = {
    sms:       'badge-info',
    email:     'badge-danger',
    push:      'badge-warning',
    whatsapp:  'badge-success',
    in_app:    'badge-info',
  };
  return <span className={map[channel] ?? 'badge-neutral'}>{channel.replace(/_/g, ' ')}</span>;
}

// ── Empty state ───────────────────────────────────────────────────────────────

function EmptyCard({ icon, message }: { icon: React.ReactNode; message: string }) {
  return (
    <div className="card px-5 py-12 flex flex-col items-center gap-3 text-center">
      <span className="icon-chip w-12 h-12 rounded-2xl bg-card text-muted">{icon}</span>
      <p className="text-sm text-sub">{message}</p>
    </div>
  );
}

// ── Zones Tab ─────────────────────────────────────────────────────────────────

function ZonesTab() {
  const { token } = useAuth();
  const { show } = useToast();
  const [zones, setZones] = useState<Zone[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!token) return;
    setLoading(true);
    api.marketplaceZones(token)
      .then((data) => setZones(data ?? []))
      .catch((e) => show(e instanceof Error ? e.message : 'Failed to load zones', 'error'))
      .finally(() => setLoading(false));
  }, [token, show]);

  if (loading) return <TableSkeleton rows={4} cols={4} />;

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-base font-black text-text">Marketplace Zones</h2>
        <span className="text-xs text-muted tabular-nums">{zones.length} zones</span>
      </div>

      {zones.length === 0 ? (
        <EmptyCard icon={<MapPin size={22} />} message="No zones configured." />
      ) : (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border">
                  <th className="th">Zone Name</th>
                  <th className="th">City</th>
                  <th className="th">SLA (mins)</th>
                  <th className="th">Surge Multiplier</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {zones.map((zone) => {
                  const surge = parseFloat(zone.surge_multiplier);
                  const surgeColor = surge > 1.5 ? 'text-primary' : surge > 1.0 ? 'text-warning' : 'text-success';
                  return (
                    <tr key={zone.id} className="hover:bg-card/60 transition-colors">
                      <td className="px-4 py-3">
                        <span className="text-sm font-bold text-text">{zone.name}</span>
                      </td>
                      <td className="px-4 py-3 text-sm text-sub">{zone.city}</td>
                      <td className="px-4 py-3">
                        <span className="text-sm font-semibold text-text tabular-nums">{zone.sla_minutes}</span>
                        <span className="text-xs text-muted ml-1">min</span>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`text-sm font-bold tabular-nums ${surgeColor}`}>{surge.toFixed(2)}×</span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Offers Tab ────────────────────────────────────────────────────────────────

function OffersTab() {
  const { token } = useAuth();
  const { show } = useToast();
  const [offers, setOffers] = useState<Offer[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!token) return;
    setLoading(true);
    api.marketplaceOffers(token)
      .then((data) => setOffers(data ?? []))
      .catch((e) => show(e instanceof Error ? e.message : 'Failed to load offers', 'error'))
      .finally(() => setLoading(false));
  }, [token, show]);

  if (loading) return <TableSkeleton rows={4} cols={4} />;

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-base font-black text-text">Marketplace Offers</h2>
        <span className="text-xs text-muted tabular-nums">{offers.length} offers</span>
      </div>

      {offers.length === 0 ? (
        <EmptyCard icon={<Star size={22} />} message="No offers configured." />
      ) : (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border">
                  <th className="th">Code</th>
                  <th className="th">Title</th>
                  <th className="th">Discount Type</th>
                  <th className="th">Discount Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {offers.map((offer) => (
                  <tr key={offer.id} className="hover:bg-card/60 transition-colors">
                    <td className="px-4 py-3">
                      <span className="font-mono text-sm font-bold text-primary bg-primary/10 px-2 py-0.5 rounded">
                        {offer.code}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-sm font-semibold text-text">{offer.title}</td>
                    <td className="px-4 py-3">
                      <span className="badge-neutral capitalize">
                        {offer.discount_type.replace(/_/g, ' ')}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span className="text-sm font-bold text-success tabular-nums">
                        {offer.discount_type === 'percentage'
                          ? `${offer.discount_value}%`
                          : fmt(offer.discount_value)}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Campaigns Tab ─────────────────────────────────────────────────────────────

function CampaignsTab() {
  const { token } = useAuth();
  const { show } = useToast();
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!token) return;
    setLoading(true);
    api.campaigns(token)
      .then((data) => setCampaigns(data ?? []))
      .catch((e) => show(e instanceof Error ? e.message : 'Failed to load campaigns', 'error'))
      .finally(() => setLoading(false));
  }, [token, show]);

  if (loading) return <TableSkeleton rows={4} cols={4} />;

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-base font-black text-text">Campaigns</h2>
        <span className="text-xs text-muted tabular-nums">{campaigns.length} campaigns</span>
      </div>

      {campaigns.length === 0 ? (
        <EmptyCard icon={<Bell size={22} />} message="No campaigns found." />
      ) : (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border">
                  <th className="th">Campaign Name</th>
                  <th className="th">Channel</th>
                  <th className="th">Budget</th>
                  <th className="th">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {campaigns.map((campaign) => (
                  <tr key={campaign.id} className="hover:bg-card/60 transition-colors">
                    <td className="px-4 py-3">
                      <span className="text-sm font-bold text-text">{campaign.name}</span>
                    </td>
                    <td className="px-4 py-3">
                      <ChannelBadge channel={campaign.channel} />
                    </td>
                    <td className="px-4 py-3">
                      <span className="text-sm font-semibold text-text tabular-nums">{fmt(campaign.budget_paise)}</span>
                    </td>
                    <td className="px-4 py-3">
                      <CampaignStatusBadge status={campaign.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Payouts Tab ───────────────────────────────────────────────────────────────

const PAYOUT_FILTER_TABS: { key: PayoutFilterTab; label: string }[] = [
  { key: 'all',      label: 'All'      },
  { key: 'pending',  label: 'Pending'  },
  { key: 'approved', label: 'Approved' },
  { key: 'paid',     label: 'Paid'     },
  { key: 'rejected', label: 'Rejected' },
];

function PayoutsTab() {
  const { token } = useAuth();
  const { show } = useToast();

  const [payouts, setPayouts] = useState<Payout[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterTab, setFilterTab] = useState<PayoutFilterTab>('all');
  const [updating, setUpdating] = useState<string | null>(null);

  const fetchPayouts = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const data = await api.adminPayouts(token);
      setPayouts(data ?? []);
    } catch (e) {
      show(e instanceof Error ? e.message : 'Failed to load payouts', 'error');
    } finally {
      setLoading(false);
    }
  }, [token, show]);

  useEffect(() => { void fetchPayouts(); }, [fetchPayouts]);

  async function handleUpdate(
    id: string,
    status: 'approved' | 'paid' | 'rejected',
  ) {
    if (!token) return;
    setUpdating(id);
    try {
      await api.updatePayoutApproval(token, id, status);
      show(
        status === 'approved' ? 'Payout approved' :
        status === 'paid'     ? 'Marked as paid'  :
        'Payout rejected',
        status === 'rejected' ? 'error' : 'success',
      );
      void fetchPayouts();
    } catch (e) {
      show(e instanceof Error ? e.message : 'Action failed', 'error');
    } finally {
      setUpdating(null);
    }
  }

  const filtered = filterTab === 'all'
    ? payouts
    : payouts.filter((p) => p.status === filterTab);

  // Count per status for filter badges
  const counts: Record<string, number> = {};
  payouts.forEach((p) => { counts[p.status] = (counts[p.status] ?? 0) + 1; });

  if (loading) return <TableSkeleton rows={6} cols={6} />;

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h2 className="text-base font-black text-text">Payout Requests</h2>
        <button
          onClick={() => void fetchPayouts()}
          className="btn-secondary btn-sm"
        >
          <RefreshCw size={14} />
          Refresh
        </button>
      </div>

      {/* Filter Tabs */}
      <div className="flex items-center gap-1 p-1 bg-surface border border-border rounded-xl w-fit flex-wrap">
        {PAYOUT_FILTER_TABS.map((tab) => {
          const count = tab.key === 'all' ? payouts.length : (counts[tab.key] ?? 0);
          return (
            <button
              key={tab.key}
              onClick={() => setFilterTab(tab.key)}
              className={`flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-sm font-bold transition-all ${
                filterTab === tab.key
                  ? 'bg-card text-text shadow-sm'
                  : 'text-muted hover:text-sub'
              }`}
            >
              {tab.label}
              {count > 0 && (
                <span className={`text-xs px-1.5 py-0.5 rounded-full font-bold tabular-nums ${
                  filterTab === tab.key ? 'bg-border text-sub' : 'bg-card text-muted'
                }`}>
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Payouts Table */}
      {filtered.length === 0 ? (
        <EmptyCard
          icon={<Wallet size={22} />}
          message={`No ${filterTab === 'all' ? '' : filterTab} payouts found.`}
        />
      ) : (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border">
                  <th className="th">Phone</th>
                  <th className="th">Role</th>
                  <th className="th">Amount</th>
                  <th className="th">Method</th>
                  <th className="th">Status</th>
                  <th className="th">Date</th>
                  <th className="th">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {filtered.map((payout) => (
                  <tr key={payout.id} className="hover:bg-card/60 transition-colors">
                    <td className="px-4 py-3 text-sm text-text font-semibold tabular-nums">{payout.phone ?? '—'}</td>
                    <td className="px-4 py-3">
                      <span className="badge-neutral capitalize">{payout.role}</span>
                    </td>
                    <td className="px-4 py-3">
                      <span className="text-sm font-bold text-text tabular-nums">{fmt(payout.amount_paise)}</span>
                    </td>
                    <td className="px-4 py-3">
                      <span className="text-xs font-semibold text-sub uppercase tracking-wide">{payout.method}</span>
                    </td>
                    <td className="px-4 py-3">
                      <PayoutStatusBadge status={payout.status} />
                    </td>
                    <td className="px-4 py-3">
                      <span className="text-xs text-muted" title={payout.created_at}>
                        {timeAgo(payout.created_at)}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1.5">
                        {payout.status === 'pending' && (
                          <>
                            <button
                              onClick={() => void handleUpdate(payout.id, 'approved')}
                              disabled={updating === payout.id}
                              className="px-3 py-1.5 rounded-lg text-xs font-bold bg-info/15 text-info hover:bg-info/25 disabled:opacity-50 transition-all"
                            >
                              Approve
                            </button>
                            <button
                              onClick={() => void handleUpdate(payout.id, 'rejected')}
                              disabled={updating === payout.id}
                              className="px-3 py-1.5 rounded-lg text-xs font-bold bg-primary/15 text-primary hover:bg-primary/25 disabled:opacity-50 transition-all"
                            >
                              Reject
                            </button>
                          </>
                        )}
                        {payout.status === 'approved' && (
                          <>
                            <button
                              onClick={() => void handleUpdate(payout.id, 'paid')}
                              disabled={updating === payout.id}
                              className="px-3 py-1.5 rounded-lg text-xs font-bold bg-success/15 text-success hover:bg-success/25 disabled:opacity-50 transition-all"
                            >
                              Mark Paid
                            </button>
                            <button
                              onClick={() => void handleUpdate(payout.id, 'rejected')}
                              disabled={updating === payout.id}
                              className="px-3 py-1.5 rounded-lg text-xs font-bold bg-primary/15 text-primary hover:bg-primary/25 disabled:opacity-50 transition-all"
                            >
                              Reject
                            </button>
                          </>
                        )}
                        {(payout.status === 'paid' || payout.status === 'rejected') && (
                          <span className="text-xs text-muted italic">No actions</span>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Main Screen ───────────────────────────────────────────────────────────────

const MAIN_TABS: { key: MainTab; label: string; icon: React.ReactNode }[] = [
  { key: 'zones',     label: 'Zones',     icon: <MapPin size={15} /> },
  { key: 'offers',    label: 'Offers',    icon: <Star size={15} />   },
  { key: 'campaigns', label: 'Campaigns', icon: <Bell size={15} />   },
  { key: 'payouts',   label: 'Payouts',   icon: <Wallet size={15} /> },
];

export default function OperationsScreen() {
  const [activeTab, setActiveTab] = useState<MainTab>('zones');

  return (
    <div className="min-h-screen bg-bg text-text">
      <div className="max-w-screen-xl mx-auto px-6 py-8 space-y-6 animate-page-in">

        {/* Header */}
        <div>
          <h1 className="text-2xl font-black text-text tracking-tight">Operations</h1>
          <p className="text-sm text-sub mt-1">Zones, offers, campaigns, and payout management.</p>
        </div>

        {/* Tabs */}
        <div className="flex items-center gap-1 p-1 bg-surface border border-border rounded-xl w-fit">
          {MAIN_TABS.map((tab) => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={`flex items-center gap-2 px-5 py-2 rounded-lg text-sm font-bold transition-all ${
                activeTab === tab.key
                  ? 'bg-card text-text shadow-sm'
                  : 'text-muted hover:text-sub'
              }`}
            >
              {tab.icon}
              {tab.label}
            </button>
          ))}
        </div>

        {/* Tab Content */}
        <div>
          {activeTab === 'zones'     && <ZonesTab     />}
          {activeTab === 'offers'    && <OffersTab    />}
          {activeTab === 'campaigns' && <CampaignsTab />}
          {activeTab === 'payouts'   && <PayoutsTab   />}
        </div>

      </div>
    </div>
  );
}
