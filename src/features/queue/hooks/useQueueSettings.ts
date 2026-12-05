import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { queueApi, type QueueSettings, type QueueStage } from '../api/queue.api'

export function useQueueSettings() {
  return useQuery({ queryKey: ['queue', 'settings'], queryFn: () => queueApi.getSettings() })
}

export function useUpdateQueueSettings(onError: (e: unknown) => void) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (patch: Partial<Omit<QueueSettings, 'stages'>>) => queueApi.updateSettings(patch),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['queue', 'settings'] }),
    onError,
  })
}

export function useReplaceQueueStages(onError: (e: unknown) => void) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (stages: QueueStage[]) => queueApi.replaceStages(stages),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['queue', 'settings'] }),
    onError,
  })
}

export function useWorkStations(branchId?: string) {
  return useQuery({ queryKey: ['queue', 'stations', branchId ?? 'all'], queryFn: () => queueApi.listStations(branchId) })
}

export function useCreateWorkStation(onError: (e: unknown) => void) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (dto: { branch_id: string; name: string; stage_keys: string[] }) => queueApi.createStation(dto),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['queue', 'stations'] }),
    onError,
  })
}

export function useDeleteWorkStation(onError: (e: unknown) => void) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => queueApi.deleteStation(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['queue', 'stations'] }),
    onError,
  })
}
