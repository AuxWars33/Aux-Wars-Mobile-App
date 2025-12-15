import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { supabase } from '@/lib/supabase';

type CountResult = number | null;

type SessionRow = {
  id: string;
  name: string;
  status: string;
  created_at: string;
  updated_at: string;
};

type TopStat = {
  label: string;
  value: string;
  accent: string;
};

export default function AnalyticsScreen() {
  const [refreshing, setRefreshing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [userCount, setUserCount] = useState<CountResult>(null);
  const [sessionCount, setSessionCount] = useState<CountResult>(null);
  const [activeSessions, setActiveSessions] = useState<CountResult>(null);
  const [roundCount, setRoundCount] = useState<CountResult>(null);
  const [voteCount, setVoteCount] = useState<CountResult>(null);
  const [recentSessions, setRecentSessions] = useState<SessionRow[]>([]);

  const stats: TopStat[] = useMemo(
    () => [
      { label: 'Total Users', value: formatCount(userCount), accent: '#8B4049' },
      { label: 'Sessions (all)', value: formatCount(sessionCount), accent: '#4A7C59' },
      { label: 'Active Sessions', value: formatCount(activeSessions), accent: '#D9981A' },
      { label: 'Rounds', value: formatCount(roundCount), accent: '#5C6BC0' },
      { label: 'Votes', value: formatCount(voteCount), accent: '#0085C3' },
    ],
    [userCount, sessionCount, activeSessions, roundCount, voteCount]
  );

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [usersRes, sessionsRes, activeRes, roundsRes, votesRes, recentRes] = await Promise.all([
        supabase.from('users').select('*', { count: 'exact', head: true }),
        supabase.from('sessions').select('*', { count: 'exact', head: true }),
        supabase
          .from('sessions')
          .select('*', { count: 'exact', head: true })
          .eq('status', 'active'),
        supabase.from('rounds').select('*', { count: 'exact', head: true }),
        supabase.from('votes').select('*', { count: 'exact', head: true }),
        supabase
          .from('sessions')
          .select('id, name, status, created_at, updated_at')
          .order('created_at', { ascending: false })
          .limit(10),
      ]);

      if (usersRes.error) throw usersRes.error;
      if (sessionsRes.error) throw sessionsRes.error;
      if (activeRes.error) throw activeRes.error;
      if (roundsRes.error) throw roundsRes.error;
      if (votesRes.error) throw votesRes.error;
      if (recentRes.error) throw recentRes.error;

      setUserCount(usersRes.count);
      setSessionCount(sessionsRes.count);
      setActiveSessions(activeRes.count);
      setRoundCount(roundsRes.count);
      setVoteCount(votesRes.count);
      setRecentSessions(recentRes.data || []);
    } catch (err: any) {
      console.warn('Analytics fetch failed, attempting mock fallback:', err);
      try {
        const mockModule = await import('../../mock-data/analytics-mock.json');
        const mock = mockModule?.default ?? mockModule;
        setUserCount(mock.userCount ?? null);
        setSessionCount(mock.sessionCount ?? null);
        setActiveSessions(mock.activeSessions ?? null);
        setRoundCount(mock.roundCount ?? null);
        setVoteCount(mock.voteCount ?? null);
        setRecentSessions(mock.recentSessions || []);
        setError('Failed to load from Supabase; showing local mock data.');
      } catch (mErr) {
        setError(err?.message || 'Unable to load analytics');
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  const onRefresh = () => {
    setRefreshing(true);
    fetchData();
  };

  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color="#8B4049" />
        <Text style={styles.subtle}>Loading analytics…</Text>
      </View>
    );
  }

  return (
    <ScrollView
      style={styles.container}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
    >
      <Text style={styles.title}>Analytics</Text>
      <Text style={styles.subtitle}>High-level stats from Supabase</Text>

      {error ? (
        <View style={styles.errorBox}>
          <Text style={styles.errorText}>{error}</Text>
        </View>
      ) : null}

      <View style={styles.cardGrid}>
        {stats.map((stat) => (
          <View key={stat.label} style={[styles.statCard, { borderColor: stat.accent }]}> 
            <Text style={styles.statLabel}>{stat.label}</Text>
            <Text style={[styles.statValue, { color: stat.accent }]}>{stat.value}</Text>
          </View>
        ))}
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Recent Sessions</Text>
        <View style={styles.tableHeader}>
          <Text style={[styles.th, { flex: 2 }]}>Name</Text>
          <Text style={[styles.th, { flex: 1 }]}>Status</Text>
          <Text style={[styles.th, { flex: 1.2 }]}>Created</Text>
        </View>
        {recentSessions.map((session) => (
          <View key={session.id} style={styles.tableRow}>
            <Text numberOfLines={1} style={[styles.td, { flex: 2 }]}>
              {session.name || 'Untitled'}
            </Text>
            <View style={[styles.statusPill, pillStyle(session.status)]}>
              <Text style={styles.statusText}>{session.status}</Text>
            </View>
            <Text style={[styles.td, { flex: 1.2 }]}>
              {new Date(session.created_at).toLocaleDateString()}
            </Text>
          </View>
        ))}
        {recentSessions.length === 0 && (
          <View style={styles.emptyState}>
            <Text style={styles.subtle}>No sessions yet.</Text>
          </View>
        )}
      </View>
    </ScrollView>
  );
}

function formatCount(count: CountResult) {
  if (count === null || count === undefined) return '—';
  return count.toLocaleString();
}

function pillStyle(status: string) {
  switch (status) {
    case 'active':
      return { backgroundColor: '#E6F4EA', borderColor: '#4CAF50' };
    case 'waiting':
      return { backgroundColor: '#FFF4E5', borderColor: '#FB8C00' };
    case 'completed':
      return { backgroundColor: '#EEF2FF', borderColor: '#5C6BC0' };
    default:
      return { backgroundColor: '#F4F4F5', borderColor: '#D4D4D8' };
  }
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FFFBF5',
    paddingHorizontal: 16,
    paddingTop: 16,
  },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFBF5',
  },
  title: {
    fontSize: 28,
    fontWeight: '700',
    color: '#2D1B3D',
  },
  subtitle: {
    fontSize: 14,
    color: '#6B7280',
    marginTop: 4,
    marginBottom: 16,
  },
  subtle: {
    color: '#6B7280',
    marginTop: 8,
  },
  errorBox: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FCA5A5',
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    marginBottom: 12,
  },
  errorText: {
    color: '#991B1B',
  },
  cardGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    marginBottom: 20,
  },
  statCard: {
    width: '48%',
    backgroundColor: '#FFF',
    borderRadius: 12,
    borderWidth: 1,
    padding: 14,
  },
  statLabel: {
    color: '#6B7280',
    fontSize: 13,
    marginBottom: 6,
  },
  statValue: {
    fontSize: 22,
    fontWeight: '700',
  },
  section: {
    backgroundColor: '#FFF',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    marginBottom: 20,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '700',
    marginBottom: 10,
    color: '#2D1B3D',
  },
  tableHeader: {
    flexDirection: 'row',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderColor: '#E5E7EB',
  },
  th: {
    fontSize: 12,
    color: '#6B7280',
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  tableRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderColor: '#F3F4F6',
  },
  td: {
    fontSize: 14,
    color: '#111827',
    paddingRight: 8,
  },
  emptyState: {
    paddingVertical: 12,
    alignItems: 'center',
  },
  statusPill: {
    flex: 1,
    borderRadius: 999,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#111827',
    textTransform: 'capitalize',
  },
});
