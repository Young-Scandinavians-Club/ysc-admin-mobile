import { Ionicons } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import useSWR from 'swr';

import { api, ApiClientError } from '@/api';
import type { Member } from '@/api/types';
import { Avatar } from '@/components/Avatar';
import type { RootStackParamList, TicketBuyer } from '@/components/navigation/types';
import { ScreenHeader } from '@/components/screens/ScreenHeader';
import { hasPublicPayableTier } from '@/lib/ticketBuyer';

type Props = NativeStackScreenProps<RootStackParamList, 'MemberSearch'>;

function memberName(member: Member): string {
  return [member.first_name, member.last_name].filter(Boolean).join(' ') || member.email;
}

export function MemberSearchScreen({ navigation, route }: Props) {
  const params = route.params;
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Member[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Same SWR key as Home / ticket selection, so this is normally already cached.
  // Only needed to know whether the event sells any public tiers.
  const { data: eventsData } = useSWR('events', () => api.eventsList({ page_size: 50 }));
  const ticketEventId = params.purpose === 'ticket' ? params.eventId : null;
  const offersPublicTickets = hasPublicPayableTier(
    eventsData?.data.find((event) => event.id === ticketEventId)?.ticket_tiers
  );

  const trimmedQuery = query.trim();
  const tooShort = trimmedQuery.length < 2;

  useEffect(() => {
    if (tooShort) return;

    let cancelled = false;
    const timer = setTimeout(() => {
      setLoading(true);
      setError(null);
      api
        .searchMembers(trimmedQuery)
        .then((response) => {
          if (cancelled) return;
          setResults([...response.data]);
        })
        .catch((err) => {
          if (cancelled) return;
          setError(err instanceof ApiClientError ? err.message : 'Search failed');
          setResults([]);
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 300);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [trimmedQuery, tooShort]);

  function selectMember(member: Member) {
    const name = memberName(member);
    if (params.purpose === 'membership') {
      if (member.has_active_membership) {
        navigation.navigate('MembershipDetails', { memberId: member.id, memberName: name });
      } else {
        navigation.navigate('MembershipPlans', { memberId: member.id, memberName: name });
      }
    } else {
      if (!member.has_active_membership) {
        const buyer: TicketBuyer = {
          kind: 'member',
          memberId: member.id,
          memberName: name,
          hasActiveMembership: false,
        };
        Alert.alert(
          'No active membership',
          offersPublicTickets
            ? `${name} does not have an active membership. They can buy this event's public tickets, but other tickets need a membership.`
            : `${name} does not have an active membership. An active membership is required to purchase event tickets.`,
          [
            { text: 'Cancel', style: 'cancel' },
            ...(offersPublicTickets
              ? [
                  {
                    text: 'Buy public tickets',
                    onPress: () =>
                      navigation.navigate('EventTicketQuantities', {
                        eventId: params.eventId,
                        eventTitle: params.eventTitle,
                        buyer,
                      }),
                  },
                ]
              : []),
            {
              text: 'Set up membership',
              // Carry the event through the membership sign-up so that, once
              // it's done, the volunteer lands back on this ticket order
              // instead of at Home.
              onPress: () =>
                navigation.navigate('MembershipPlans', {
                  memberId: member.id,
                  memberName: name,
                  resumeTicket: { eventId: params.eventId, eventTitle: params.eventTitle },
                }),
            },
          ]
        );
        return;
      }

      navigation.navigate('EventTicketQuantities', {
        eventId: params.eventId,
        eventTitle: params.eventTitle,
        buyer: {
          kind: 'member',
          memberId: member.id,
          memberName: name,
          hasActiveMembership: true,
        },
      });
    }
  }

  return (
    <View className="flex-1 bg-zinc-50">
      <ScreenHeader
        title="Find member"
        subtitle={params.purpose === 'ticket' ? params.eventTitle : 'Membership'}
        onBack={() => navigation.goBack()}
      />

      <View className="px-4 pt-4">
        <View className="flex-row items-center rounded-xl border border-zinc-200 bg-white px-3">
          <Ionicons name="search" size={18} color="#a1a1aa" />
          <TextInput
            className="ml-2 min-h-[44px] flex-1 text-base text-zinc-900"
            placeholder="Search by name or email"
            placeholderTextColor="#a1a1aa"
            value={query}
            onChangeText={setQuery}
            autoCapitalize="none"
            autoCorrect={false}
            autoFocus
            returnKeyType="search"
            // Enter/"Search" on the keyboard picks the top result, so a
            // uniquely-named member is select-by-typing with no reach for the
            // list.
            onSubmitEditing={() => {
              const first = results[0];
              if (!tooShort && !loading && first) selectMember(first);
            }}
          />
        </View>
      </View>

      {error && (
        <View className="px-6 py-3">
          <Text className="text-sm text-rose-600">{error}</Text>
        </View>
      )}

      {loading ? (
        <View className="items-center py-8">
          <ActivityIndicator color="#144993" />
        </View>
      ) : (
        <FlatList
          data={tooShort ? [] : results}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
          ListHeaderComponent={
            params.purpose === 'ticket' && offersPublicTickets ? (
              <TouchableOpacity
                className="mb-3 flex-row items-center rounded-xl border border-green-100 bg-green-50 p-4 active:scale-[0.98]"
                onPress={() =>
                  navigation.navigate('GuestDetails', {
                    eventId: params.eventId,
                    eventTitle: params.eventTitle,
                  })
                }
                accessibilityLabel="Sell public tickets to a guest">
                <View className="mr-4 h-11 w-11 items-center justify-center rounded-full bg-green-100">
                  <Ionicons name="person-add-outline" size={20} color="#15803d" />
                </View>
                <View className="flex-1">
                  <Text className="text-base font-semibold text-green-900">Sell to a guest</Text>
                  <Text className="mt-0.5 text-sm text-green-800">
                    No account needed — public tickets only
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color="#15803d" />
              </TouchableOpacity>
            ) : undefined
          }
          renderItem={({ item }) => (
            <TouchableOpacity
              className="mb-3 flex-row items-center rounded-xl border border-zinc-100 bg-white p-4 transition-transform duration-150 ease-in-out active:scale-[0.98]"
              onPress={() => selectMember(item)}>
              <View className="mr-4">
                <Avatar uri={item.avatar_url} size={44} />
              </View>
              <View className="flex-1">
                <Text className="text-base font-semibold text-zinc-900">{memberName(item)}</Text>
                <Text className="mt-0.5 text-sm text-zinc-500">{item.email}</Text>
              </View>
              {item.has_active_membership && (
                <View className="rounded-full bg-blue-50 px-2 py-1">
                  <Text className="text-xs font-medium text-blue-700">Member</Text>
                </View>
              )}
            </TouchableOpacity>
          )}
          ListEmptyComponent={
            tooShort ? (
              <View className="items-center py-12">
                <Text className="text-sm text-zinc-500">Type at least 2 characters to search</Text>
              </View>
            ) : (
              <View className="items-center py-12">
                <Text className="text-sm text-zinc-500">No members found</Text>
              </View>
            )
          }
        />
      )}
    </View>
  );
}
