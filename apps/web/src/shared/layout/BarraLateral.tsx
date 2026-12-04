import { StoreIcon } from 'lucide-react'
import type { ComponentProps, ReactNode } from 'react'

import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  SidebarRail,
  useSidebar,
} from '@/shared/ui/sidebar'

import type { GrupoDoMenu, Modulo } from './menu'

// Bloco sidebar-03 do shadcn/ui
export function BarraLateral({
  empresa,
  grupos,
  atual,
  aoEscolher,
  rodape,
  ...props
}: ComponentProps<typeof Sidebar> & {
  empresa: string
  grupos: GrupoDoMenu[]
  atual: Modulo
  aoEscolher: (modulo: Modulo) => void
  rodape: ReactNode
}) {
  const { setOpenMobile } = useSidebar()

  function escolher(modulo: Modulo) {
    aoEscolher(modulo)
    setOpenMobile(false)
  }

  return (
    <Sidebar {...props}>
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" asChild>
              <div>
                <div className="flex aspect-square size-8 items-center justify-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground">
                  <StoreIcon className="size-4" />
                </div>
                <div className="flex flex-col gap-0.5 leading-none">
                  <span className="font-medium">Bottega</span>
                  <h2 className="truncate text-xs font-normal text-muted-foreground">{empresa}</h2>
                </div>
              </div>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <nav aria-label="Módulos">
            <SidebarMenu>
              {grupos.map((grupo) => (
                <SidebarMenuItem key={grupo.nome}>
                  <span
                    id={`grupo-${grupo.nome}`}
                    className="flex h-8 items-center px-2 text-sm font-medium"
                  >
                    {grupo.nome}
                  </span>
                  <SidebarMenuSub aria-labelledby={`grupo-${grupo.nome}`}>
                    {grupo.itens.map((item) => (
                      <SidebarMenuSubItem key={item.id}>
                        <SidebarMenuSubButton asChild isActive={item.id === atual}>
                          <button
                            type="button"
                            aria-current={item.id === atual ? 'page' : undefined}
                            onClick={() => escolher(item.id)}
                            className="w-full"
                          >
                            {item.nome}
                          </button>
                        </SidebarMenuSubButton>
                      </SidebarMenuSubItem>
                    ))}
                  </SidebarMenuSub>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </nav>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter>{rodape}</SidebarFooter>
      <SidebarRail />
    </Sidebar>
  )
}
