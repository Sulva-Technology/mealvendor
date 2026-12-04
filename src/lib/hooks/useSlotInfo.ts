'use client';

import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { campusesApi, profileApi, qk } from '@/src/lib/api/vendor';
import { buildSlotInfo } from '@/src/lib/slot-groups';

/** Resolves deliverySlotId -> name/time from the vendor's campus config. */
export function useSlotInfo() {
  const profile = useQuery({ queryKey: qk.profile(), queryFn: profileApi.get });
  const campusId = profile.data?.campusId;
  const slots = useQuery({
    queryKey: campusId ? qk.deliverySlots(campusId) : ['delivery-slots', 'pending'],
    queryFn: () => campusesApi.deliverySlots(campusId as string),
    enabled: !!campusId,
    staleTime: 5 * 60 * 1000,
  });
  return useMemo(() => buildSlotInfo(slots.data ?? []), [slots.data]);
}
