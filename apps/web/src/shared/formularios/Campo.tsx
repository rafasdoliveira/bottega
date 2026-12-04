import type { ReactNode } from 'react'

export function Campo({
  rotulo,
  erro,
  children,
}: {
  rotulo: string
  erro?: string
  children: ReactNode
}) {
  return (
    <label className="flex flex-col gap-1 text-sm text-slate-700">
      {rotulo}
      {children}
      {erro && <span className="text-red-700">{erro}</span>}
    </label>
  )
}

export const classeDoInput = 'rounded border border-slate-300 px-3 py-2'
export const classeDoBotao =
  'rounded bg-slate-900 px-4 py-2 font-medium text-white disabled:opacity-60'
