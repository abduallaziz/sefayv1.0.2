'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { X, Plus, Trash2, Pencil, Check, ChevronUp, ChevronDown } from 'lucide-react'
import { useCategories, useCreateCategory, useUpdateCategory, useDeleteCategory, useReorderCategories } from '../hooks/useItems'
import { Button } from '@/shared/ui/button'
import { ConfirmDialog } from '@/shared/ui/confirm-dialog'
import { useEscapeClose } from '@/shared/hooks/useEscapeClose'

type CatType = 'product' | 'service'
const CATEGORY_TYPES: CatType[] = ['product', 'service']

interface Props {
  open: boolean
  onClose: () => void
}

const inputClass = "px-3 py-2 text-sm bg-posCloud-background dark:bg-posCloudDark-background border border-posCloud-border dark:border-posCloudDark-border text-posCloud-text-primary dark:text-posCloudDark-text-primary rounded-lg focus:outline-none focus:border-posCloud-primary placeholder:text-posCloud-text-tertiary dark:placeholder:text-posCloudDark-text-tertiary"

export function CategoriesModal({ open, onClose }: Props) {
  const t = useTranslations('items')
  const { data: categories = [], isLoading } = useCategories()
  const createCategory = useCreateCategory()
  const updateCategory = useUpdateCategory()
  const deleteCategory = useDeleteCategory()
  const reorderCategories = useReorderCategories()

  const [name, setName] = useState('')
  const [type, setType] = useState<CatType>('service')
  const [editId, setEditId] = useState<string | null>(null)
  const [editName, setEditName] = useState('')
  const [deleteId, setDeleteId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEscapeClose(open, onClose, deleteId === null)

  if (!open) return null

  // Expense categories belong to the expenses module; only item categories are managed here.
  const visible = categories.filter((c) => c.type === 'product' || c.type === 'service')

  const fail = () => setError(t('categoryError'))

  const move = (index: number, dir: -1 | 1) => {
    const target = index + dir
    if (target < 0 || target >= visible.length) return
    const ids = visible.map((c) => c.id)
    ;[ids[index], ids[target]] = [ids[target], ids[index]]
    setError(null)
    reorderCategories.mutate(ids, { onError: fail })
  }

  const handleAdd = () => {
    const value = name.trim()
    if (!value) { setError(t('categoryNameRequired')); return }
    setError(null)
    createCategory.mutate(
      { name: value, type },
      { onSuccess: () => setName(''), onError: fail },
    )
  }

  const handleSaveEdit = () => {
    const value = editName.trim()
    if (!editId) return
    if (!value) { setError(t('categoryNameRequired')); return }
    setError(null)
    updateCategory.mutate(
      { id: editId, name: value },
      { onSuccess: () => setEditId(null), onError: fail },
    )
  }

  const handleDelete = () => {
    const id = deleteId
    setDeleteId(null)
    if (!id) return
    setError(null)
    deleteCategory.mutate(id, {
      onError: (err: unknown) => {
        const msg = err instanceof Error ? err.message : ''
        setError(msg.includes('linked items') ? t('categoryHasItems') : t('categoryError'))
      },
    })
  }

  return (
    <div className="fixed inset-0 z-[400] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="bg-posCloud-surface dark:bg-posCloudDark-surface border border-posCloud-border dark:border-posCloudDark-border rounded-xl shadow-xl w-full max-w-lg max-h-[85vh] flex flex-col">
        <div className="flex items-center justify-between p-5 border-b border-posCloud-border dark:border-posCloudDark-border shrink-0">
          <h2 className="text-lg font-semibold text-posCloud-text-primary dark:text-posCloudDark-text-primary">{t('manageCategories')}</h2>
          <button type="button" onClick={onClose} aria-label={t('close')} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/5 text-posCloud-text-tertiary dark:text-posCloudDark-text-tertiary hover:text-posCloud-text-primary dark:hover:text-posCloudDark-text-primary transition-colors">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-2">
          {isLoading ? (
            <div className="h-10 bg-posCloud-background dark:bg-posCloudDark-background rounded animate-pulse" />
          ) : visible.length === 0 ? (
            <p className="text-sm text-posCloud-text-tertiary dark:text-posCloudDark-text-tertiary text-center py-4">{t('noCategories')}</p>
          ) : (
            visible.map((c, index) => (
              <div key={c.id} className="flex items-center justify-between gap-2 p-3 rounded-lg border border-posCloud-border dark:border-posCloudDark-border bg-posCloud-background dark:bg-posCloudDark-background">
                {editId === c.id ? (
                  <>
                    <input
                      autoFocus
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      onKeyDown={(e) => { if (e.key === 'Enter') handleSaveEdit() }}
                      className={`${inputClass} flex-1 min-w-0`}
                    />
                    <button
                      type="button"
                      aria-label={t('save')}
                      title={t('save')}
                      disabled={updateCategory.isPending}
                      onClick={handleSaveEdit}
                      className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/5 text-posCloud-primary transition-colors"
                    >
                      <Check className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      aria-label={t('cancel')}
                      title={t('cancel')}
                      onClick={() => setEditId(null)}
                      className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/5 text-posCloud-text-tertiary dark:text-posCloudDark-text-tertiary transition-colors"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </>
                ) : (
                  <>
                    <div className="min-w-0">
                      <p className="font-medium text-sm text-posCloud-text-primary dark:text-posCloudDark-text-primary truncate">{c.name}</p>
                      <p className="text-xs text-posCloud-text-tertiary dark:text-posCloudDark-text-tertiary">{t(c.type)}</p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        aria-label={t('moveUp')}
                        title={t('moveUp')}
                        disabled={index === 0 || reorderCategories.isPending}
                        onClick={() => move(index, -1)}
                        className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/5 text-posCloud-text-tertiary dark:text-posCloudDark-text-tertiary hover:text-posCloud-text-primary dark:hover:text-posCloudDark-text-primary transition-colors disabled:opacity-30 disabled:pointer-events-none"
                      >
                        <ChevronUp className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        aria-label={t('moveDown')}
                        title={t('moveDown')}
                        disabled={index === visible.length - 1 || reorderCategories.isPending}
                        onClick={() => move(index, 1)}
                        className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/5 text-posCloud-text-tertiary dark:text-posCloudDark-text-tertiary hover:text-posCloud-text-primary dark:hover:text-posCloudDark-text-primary transition-colors disabled:opacity-30 disabled:pointer-events-none"
                      >
                        <ChevronDown className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        aria-label={t('editCategory')}
                        title={t('editCategory')}
                        onClick={() => { setEditId(c.id); setEditName(c.name); setError(null) }}
                        className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/5 text-posCloud-text-tertiary dark:text-posCloudDark-text-tertiary hover:text-posCloud-text-primary dark:hover:text-posCloudDark-text-primary transition-colors"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        aria-label={t('deleteCategory')}
                        title={t('deleteCategory')}
                        onClick={() => setDeleteId(c.id)}
                        className="p-1.5 rounded-lg hover:bg-posCloud-danger-light dark:hover:bg-posCloud-danger/15 text-posCloud-text-tertiary dark:text-posCloudDark-text-tertiary hover:text-posCloud-danger transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </>
                )}
              </div>
            ))
          )}
        </div>

        <div className="border-t border-posCloud-border dark:border-posCloudDark-border p-5 shrink-0">
          <p className="text-sm font-medium text-posCloud-text-primary dark:text-posCloudDark-text-primary mb-3">{t('addCategory')}</p>
          <div className="grid grid-cols-2 gap-2">
            <input
              placeholder={t('categoryName')}
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') handleAdd() }}
              className={`${inputClass} col-span-2`}
            />
            <select value={type} onChange={(e) => setType(e.target.value as CatType)} className={`${inputClass} col-span-2`}>
              {CATEGORY_TYPES.map((ct) => (
                <option key={ct} value={ct}>{t(ct)}</option>
              ))}
            </select>
          </div>
          {error && <p role="alert" className="mt-2 text-sm text-posCloud-danger">{error}</p>}
          <Button onClick={handleAdd} disabled={createCategory.isPending} className="mt-3 w-full">
            <Plus className="w-4 h-4" />
            {t('addCategory')}
          </Button>
        </div>
      </div>
      <ConfirmDialog
        open={deleteId !== null}
        onClose={() => setDeleteId(null)}
        onConfirm={handleDelete}
        variant="danger"
        title={t('deleteCategory')}
        message={t('deleteCategoryConfirm')}
        confirmLabel={t('delete')}
        cancelLabel={t('cancel')}
      />
    </div>
  )
}
