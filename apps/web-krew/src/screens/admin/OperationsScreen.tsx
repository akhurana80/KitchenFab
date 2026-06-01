import { useState, useEffect, useCallback } from 'react';
import { api } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../components/Toast';
import { TableSkeleton } from '../../components/Skeleton';
import { fmt, timeAgo } from '../../utils/format';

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
    pending:  'bg-warning/15 text-warning',
    approved: 'bg-info/15 text-info',
    paid:     'bg-success/15 text-success',
    rejected: 'bg-primary/15 text-primary',
  };
  const cls = map[status] ?? 'bg-border/50 text-sub';
  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold capitalize ${cls}`}>
      {status}
    </span>
  );
}

function CampaignStatusBadge({ status }: { status: string }) {
  const map: Record<string, string> = {
    active:   'bg-success/15 text-success',
    paused:   'bg-warning/15 text-warning',
    ended:    'bg-border/50 text-muted',
    draft:    'bg-card text-sub border border-border',
  };
  const cls = map[status] ?? 'bg-border/50 text-sub';
  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold capitalize ${cls}`}>
      {status}
    </span>
  );
}

function ChannelBadge({ channel }: { channel: string }) {
  const map: Record<string, string> = {
    sms:       'bg-info/15 text-info',
    email:     'bg-primary/15 text-primary',
    push:      'bg-warning/15 text-warning',
    whatsapp:  'bg-success/15 text-success',
    in_app:    'bg-info/15 text-info',
  };
  const cls = map[channel] ?? 'bg-border/50 text-sub';
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-semibold uppercase tracking-wide ${cls}`}>
      {channel.replace(/_/g, ' ')}
    </span>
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
        <span className="text-xs text-muted">{zones.length} zones</span>
      </div>

      {zones.length === 0 ? (
        <div className="bg-[#141414] border border-[#2A2A2A] rounded-xl p-10 text-center">
          <p className="text-sm text-muted">No zones configured.</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-[#2A2A2A]">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[#2A2A2A] bg-[#1E1E1E]">
                <th className="text-left px-4 py-3 text-xs font-semibold text-muted uppercase tracking-wider">Zone Name</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-muted uppercase tracking-wider">City</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-muted uppercase tracking-wider">SLA (mins)</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-muted uppercase tracking-wider">Surge Multiplier</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#2A2A2A]">
              {zones.map((zone) => {
                const surge = parseFloat(zone.surge_multiplier);
                const surgeColor = surge > 1.5 ? 'text-primary' : surge > 1.0 ? 'text-warning' : 'text-success';
                return (
                  <tr key={zone.id} className="bg-[#141414] hover:bg-[#1E1E1E] transition-colors">
                    <td className="px-4 py-3">
                      <span className="text-sm font-bold text-text">{zone.name}</span>
                    </td>
                    <td className="px-4 py-3 text-sm text-sub">{zone.city}</td>
                    <td className="px-4 py-3">
                      <span className="text-sm font-semibold text-text">{zone.sla_minutes}</span>
                      <span className="text-xs text-muted ml-1">min</span>
                    </td>
                    <td className="px-4 py-3">
                      <span className={`text-sm font-bold ${surgeColor}`}>{surge.toFixed(2)}×</span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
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
        <span className="text-xs text-muted">{offers.length} offers</span>
      </div>

      {offers.length === 0 ? (
        <div className="bg-[#141414] border border-[#2A2A2A] rounded-xl p-10 text-center">
          <p className="text-sm text-muted">No offers configured.</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-[#2A2A2A]">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[#2A2A2A] bg-[#1E1E1E]">
                <th className="text-left px-4 py-3 text-xs font-semibold text-muted uppercase tracking-wider">Code</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-muted uppercase tracking-wider">Title</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-muted uppercase tracking-wider">Discount Type</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-muted uppercase tracking-wider">Discount Value</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#2A2A2A]">
              {offers.map((offer) => (
                <tr key={offer.id} className="bg-[#141414] hover:bg-[#1E1E1E] transition-colors">
                  <td className="px-4 py-3">
                    <span className="font-mono text-sm font-bold text-primary bg-primary/10 px-2 py-0.5 rounded">
                      {offer.code}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-sm font-semibold text-text">{offer.title}</td>
                  <td className="px-4 py-3">
                    <span className="text-xs font-semibold text-sub bg-[#1E1E1E] border border-[#2A2A2A] px-2 py-0.5 rounded-md capitalize">
                      {offer.discount_type.replace(/_/g, ' ')}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <span className="text-sm font-bold text-success">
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
        <span className="text-xs text-muted">{campaigns.length} campaigns</span>
      </div>

      {campaigns.length === 0 ? (
        <div className="bg-[#141414] border border-[#2A2A2A] rounded-xl p-10 text-center">
          <p className="text-sm text-muted">No campaigns found.</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-[#2A2A2A]">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[#2A2A2A] bg-[#1E1E1E]">
                <th className="text-left px-4 py-3 text-xs font-semibold text-muted uppercase tracking-wider">Campaign Name</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-muted uppercase tracking-wider">Channel</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-muted uppercase tracking-wider">Budget</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-muted uppercase tracking-wider">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#2A2A2A]">
              {campaigns.map((campaign) => (
                <tr key={campaign.id} className="bg-[#141414] hover:bg-[#1E1E1E] transition-colors">
                  <td className="px-4 py-3">
                    <span className="text-sm font-bold text-text">{campaign.name}</span>
                  </td>
                  <td className="px-4 py-3">
                    <ChannelBadge channel={campaign.channel} />
                  </td>
                  <td className="px-4 py-3">
                    <span className="text-sm font-semibold text-text">{fmt(campaign.budget_paise)}</span>
                  </td>
                  <td className="px-4 py-3">
                    <CampaignStatusBadge status={campaign.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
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
          className="px-3 py-1.5 rounded-lg text-xs font-semibold text-sub border border-[#2A2A2A] hover:border-muted hover:text-text transition-all"
        >
          Refresh
        </button>
      </div>

      {/* Filter Tabs */}
      <div className="flex items-center gap-1 p-1 bg-[#141414] border border-[#2A2A2A] rounded-xl w-fit flex-wrap">
        {PAYOUT_FILTER_TABS.map((tab) => {
          const count = tab.key === 'all' ? payouts.length : (counts[tab.key] ?? 0);
          return (
            <button
              key={tab.key}
              onClick={() => setFilterTab(tab.key)}
              className={`flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-sm font-bold transition-all ${
                filterTab === tab.key
                  ? 'bg-[#1E1E1E] text-text shadow-sm'
                  : 'text-muted hover:text-sub'
              }`}
            >
              {tab.label}
              {count > 0 && (
                <span className={`text-xs px-1.5 py-0.5 rounded-full font-bold ${
                  filterTab === tab.key ? 'bg-[#2A2A2A] text-sub' : 'bg-[#1E1E1E] text-muted'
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
        <div className="bg-[#141414] border border-[#2A2A2A] rounded-xl p-10 text-center">
          <p className="text-sm text-muted">No {filterTab === 'all' ? '' : filterTab} payouts found.</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-[#2A2A2A]">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[#2A2A2A] bg-[#1E1E1E]">
                <th className="text-left px-4 py-3 text-xs font-semibold text-muted uppercase tracking-wider">Phone</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-muted uppercase tracking-wider">Role</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-muted uppercase tracking-wider">Amount</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-muted uppercase tracking-wider">Method</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-muted uppercase tracking-wider">Status</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-muted uppercase tracking-wider">Date</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-muted uppercase tracking-wider">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#2A2A2A]">
              {filtered.map((payout) => (
                <tr key={payout.id} className="bg-[#141414] hover:bg-[#1E1E1E] transition-colors">
                  <td className="px-4 py-3 text-sm text-text font-semibold">{payout.phone ?? '—'}</td>
                  <td className="px-4 py-3">
                    <span className="text-xs font-semibold text-sub capitalize bg-[#1E1E1E] border border-[#2A2A2A] px-2 py-0.5 rounded-md">
                      {payout.role}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <span className="text-sm font-bold text-text">{fmt(payout.amount_paise)}</span>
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
                            className="px-2.5 py-1 rounded-lg text-xs font-bold bg-info/10 text-info hover:bg-info/20 disabled:opacity-50 transition-all"
                          >
                            Approve
                          </button>
                          <button
                            onClick={() => void handleUpdate(payout.id, 'rejected')}
                            disabled={updating === payout.id}
                            className="px-2.5 py-1 rounded-lg text-xs font-bold bg-primary/10 text-primary hover:bg-primary/20 disabled:opacity-50 transition-all"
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
                            className="px-2.5 py-1 rounded-lg text-xs font-bold bg-success/10 text-success hover:bg-success/20 disabled:opacity-50 transition-all"
                          >
                            Mark Paid
                          </button>
                          <button
                            onClick={() => void handleUpdate(payout.id, 'rejected')}
                            disabled={updating === payout.id}
                            className="px-2.5 py-1 rounded-lg text-xs font-bold bg-primary/10 text-primary hover:bg-primary/20 disabled:opacity-50 transition-all"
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
      )}
    </div>
  );
}

// ── Main Screen ───────────────────────────────────────────────────────────────

const MAIN_TABS: { key: MainTab; label: string }[] = [
  { key: 'zones',     label: 'Zones'     },
  { key: 'offers',    label: 'Offers'    },
  { key: 'campaigns', label: 'Campaigns' },
  { key: 'payouts',   label: 'Payouts'   },
];

export default function OperationsScreen() {
  const [activeTab, setActiveTab] = useState<MainTab>('zones');

  return (
    <div className="min-h-screen bg-[#0A0A0A] text-text">
      <div className="max-w-screen-xl mx-auto px-6 py-8 space-y-6">

        {/* Header */}
        <div>
          <h1 className="text-2xl font-black text-text tracking-tight">Operations</h1>
          <p className="text-sm text-sub mt-1">Zones, offers, campaigns, and payout management.</p>
        </div>

        {/* Tabs */}
        <div className="flex items-center gap-1 p-1 bg-[#141414] border border-[#2A2A2A] rounded-xl w-fit">
          {MAIN_TABS.map((tab) => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={`px-5 py-2 rounded-lg text-sm font-bold transition-all ${
                activeTab === tab.key
                  ? 'bg-[#1E1E1E] text-text shadow-sm'
                  : 'text-muted hover:text-sub'
              }`}
            >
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
