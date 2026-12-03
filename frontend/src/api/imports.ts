import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from './client'
import type { DataResponse, ImportBatch, ImportCommit, ImportPreview } from './types'

export function usePreviewImport() {
  return useMutation({
    mutationFn: async (file: File) => {
      const form = new FormData()
      form.append('file', file)
      return (await api.upload<DataResponse<ImportPreview>>('/imports/reservations/preview', form)).data
    },
  })
}

export function useCommitImport() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async (batchId: number) => (await api.post<DataResponse<ImportCommit>>(`/imports/reservations/${batchId}/commit`)).data,
    onSuccess: () => Promise.all([client.invalidateQueries({ queryKey: ['reservations'] }), client.invalidateQueries({ queryKey: ['rooms'] })]),
  })
}

export async function fetchImportBatch(batchId: number): Promise<ImportBatch> {
  return (await api.get<DataResponse<ImportBatch>>(`/imports/${batchId}`)).data
}
