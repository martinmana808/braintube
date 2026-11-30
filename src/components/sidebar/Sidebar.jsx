import { useState } from 'react';
import {
  BookmarkCheck,
  ChevronRight,
  Clock4,
  Crosshair,
  Ellipsis,
  FolderPlus,
  Globe,
  Instagram,
  Layers,
  List,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Trash2,
  X,
  Youtube,
} from 'lucide-react';
import { cn } from '../../lib/cn';
import { compactNumber } from '../../lib/format';
import { YOUTUBE_DAILY_LIMIT } from '../../lib/quota';
import { readJSON, writeJSON } from '../../lib/storage';
import { useApp } from '../../data/AppProvider';
import { Avatar } from '../ui/Avatar';
import { Button, IconButton } from '../ui/Button';
import { CountPill } from '../ui/Badges';
import { Kbd } from '../ui/Kbd';
import { LogoMark, Wordmark } from '../ui/Logo';
import { Segmented } from '../ui/Segmented';
import { Tip } from '../ui/Tip';
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from '../ui/Menu';
import { ConfirmDialog } from '../ui/Modal';
import { ChannelRow } from './ChannelRow';

const VIEW_KEY = 'bt:v2:sidebar-view';

function Label({ children, className }) {
  return <p className={cn('px-1 pb-1.5 text-[11px] font-medium text-zinc-400', className)}>{children}</p>;
}

function CategoryGroup({ category, channels, open, onToggle }) {
  const { ui, toggleSoloCategory, deleteCategory } = useApp();
  const [confirm, setConfirm] = useState(false);
  const soloed = category && ui.soloCategoryIds.includes(category.id);
  return (
    <div className="mb-1">
      <div className="group/cat flex h-8 items-center gap-1 rounded-lg pr-1 hover:bg-zinc-900/[0.04]">
        <button type="button" onClick={onToggle} aria-expanded={open} className="flex min-w-0 flex-1 items-center gap-1.5 pl-1.5 text-left">
          <ChevronRight className={cn('size-3.5 shrink-0 text-zinc-400 transition-transform duration-200', open && 'rotate-90')} />
          <span className={cn('truncate text-[12.5px] font-medium', soloed ? 'text-brand-700' : 'text-zinc-600')}>{category ? category.name : 'No category'}</span>
          <span className="text-[11px] tabular-nums text-zinc-400">{channels.length}</span>
        </button>
        {category && (
          <>
            <IconButton
              label={soloed ? 'Show all' : `Focus on ${category.name}`}
              size="xs"
              onClick={() => toggleSoloCategory(category.id)}
              className={cn('opacity-0 group-hover/cat:opacity-100 focus-visible:opacity-100', soloed && 'text-brand-600 opacity-100')}
            >
              <Crosshair />
            </IconButton>
            <Menu>
              <MenuTrigger asChild>
                <button type="button" aria-label={`${category.name} options`} className="flex size-6 items-center justify-center rounded-md text-zinc-400 opacity-0 hover:bg-zinc-900/[0.06] hover:text-zinc-800 group-hover/cat:opacity-100 data-[state=open]:opacity-100">
                  <Ellipsis className="size-3.5" />
                </button>
              </MenuTrigger>
              <MenuContent align="end">
                <MenuItem tone="danger" icon={<Trash2 />} onSelect={() => setConfirm(true)}>
                  Delete category
                </MenuItem>
              </MenuContent>
            </Menu>
            <ConfirmDialog
              open={confirm}
              onOpenChange={setConfirm}
              title={`Delete “${category.name}”?`}
              description="Its channels stay; they just won't have a category."
              confirmLabel="Delete category"
              onConfirm={() => deleteCategory(category.id)}
            />
          </>
        )}
      </div>
      {open && (
        <div className="mt-0.5">
          {channels.length ? (
            channels.map((channel) => <ChannelRow key={channel.id} channel={channel} indent />)
          ) : (
            <p className="py-1.5 pl-7 text-xs text-zinc-400">No channels yet</p>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Left sidebar. `collapsed` shows an icon rail.
 * `searchRef` lets the dashboard focus search with "/".
 */
export function Sidebar({ collapsed, onToggleCollapsed, onAdd, onNewCategory, onOpenSettings, searchRef, onNavigate }) {
  const app = useApp();
  const { ui, patchUi, channels, categories, savedCount, clearSolo, syncing, syncFeed, youtubeUsage, user, signOut, quotaExceeded } = app;
  const [view, setView] = useState(() => readJSON(VIEW_KEY, 'list'));
  const [closedGroups, setClosedGroups] = useState(() => new Set());
  const soloCount = ui.soloChannelIds.length + ui.soloCategoryIds.length;
  const name = user.user_metadata?.full_name || user.user_metadata?.name || user.email?.split('@')[0] || 'You';
  const sortedChannels = [...channels].sort((a, b) => a.name.localeCompare(b.name));

  const changeView = (next) => {
    setView(next);
    writeJSON(VIEW_KEY, next);
  };
  const toggleGroup = (id) =>
    setClosedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const refreshButton = (
    <IconButton
      label={quotaExceeded ? 'YouTube quota reached for today' : `Refresh feed · ${compactNumber(youtubeUsage)} / ${compactNumber(YOUTUBE_DAILY_LIMIT)} units today`}
      side={collapsed ? 'right' : 'top'}
      onClick={() => syncFeed({ force: true })}
      disabled={syncing}
    >
      <RefreshCw className={cn(syncing && 'animate-spin')} />
    </IconButton>
  );

  const userMenu = (
    <Menu>
      <MenuTrigger asChild>
        <button
          type="button"
          className={cn('flex min-w-0 items-center gap-2 rounded-lg p-1 text-left transition-colors hover:bg-zinc-900/[0.05] data-[state=open]:bg-zinc-900/[0.05]', !collapsed && 'flex-1 pr-2')}
        >
          <Avatar src={user.user_metadata?.avatar_url} name={name} size={26} />
          {!collapsed && (
            <span className="min-w-0">
              <span className="block truncate text-[13px] font-medium text-zinc-800">{name}</span>
            </span>
          )}
        </button>
      </MenuTrigger>
      <MenuContent side="top" align="start">
        <div className="px-2 py-1.5">
          <p className="truncate text-[13px] font-medium text-zinc-900">{name}</p>
          <p className="truncate text-xs text-zinc-500">{user.email}</p>
        </div>
        <MenuSeparator />
        <MenuItem icon={<Settings />} onSelect={() => onOpenSettings('general')}>
          Settings
        </MenuItem>
        <MenuItem icon={<Plus />} onSelect={() => onOpenSettings('iphone')}>
          Share from iPhone
        </MenuItem>
        <MenuSeparator />
        <MenuItem icon={<LogOut />} onSelect={signOut}>
          Sign out
        </MenuItem>
      </MenuContent>
    </Menu>
  );

  // ------------------------------------------------------------ icon rail
  if (collapsed) {
    return (
      <aside className="flex h-full w-[64px] flex-col items-center py-3">
        <Tip label="Expand sidebar" shortcut="[" side="right">
          <button type="button" onClick={onToggleCollapsed} className="group/logo relative mb-3 flex size-10 items-center justify-center rounded-xl hover:bg-zinc-900/[0.05]">
            <LogoMark size={26} className="transition-opacity group-hover/logo:opacity-0" />
            <PanelLeftOpen className="absolute size-[18px] text-zinc-600 opacity-0 transition-opacity group-hover/logo:opacity-100" />
          </button>
        </Tip>
        <div className="flex flex-col items-center gap-1">
          <IconButton label="Search" shortcut="/" side="right" size="lg" onClick={() => onToggleCollapsed(true)}>
            <Search />
          </IconButton>
          <IconButton label="Add to BrainTube" shortcut="N" side="right" size="lg" onClick={onAdd}>
            <Plus />
          </IconButton>
          <Tip label={ui.savedOpen ? 'Hide Saved' : 'Show Saved'} side="right">
            <button
              type="button"
              onClick={() => patchUi({ savedOpen: !ui.savedOpen })}
              className={cn('relative flex size-10 items-center justify-center rounded-xl text-zinc-500 hover:bg-zinc-900/[0.05] hover:text-zinc-900', ui.savedOpen && 'bg-white text-zinc-900 shadow-card ring-1 ring-zinc-900/5')}
            >
              <BookmarkCheck className="size-5" />
              {savedCount > 0 && <span className="absolute -right-0.5 -top-0.5 rounded-full bg-zinc-900 px-1 text-[9.5px] font-semibold leading-4 text-white">{savedCount}</span>}
            </button>
          </Tip>
        </div>
        <div className="my-3 h-px w-8 bg-line" />
        <div className="flex min-h-0 w-full flex-1 flex-col items-center gap-0.5 overflow-y-auto scroll-quiet">
          {sortedChannels.map((channel) => (
            <ChannelRow key={channel.id} channel={channel} collapsed />
          ))}
          {soloCount > 0 && (
            <IconButton label="Show all channels" side="right" onClick={clearSolo} className="mt-1 text-brand-600">
              <X />
            </IconButton>
          )}
        </div>
        <div className="flex flex-col items-center gap-1 pt-2">
          {refreshButton}
          {userMenu}
        </div>
      </aside>
    );
  }

  // ------------------------------------------------------------ full sidebar
  const groups = [
    ...categories.map((category) => ({ id: category.id, category, channels: sortedChannels.filter((c) => c.categoryId === category.id) })),
    { id: 'none', category: null, channels: sortedChannels.filter((c) => !c.categoryId || !categories.some((cat) => cat.id === c.categoryId)) },
  ];

  return (
    <aside className="flex h-full w-[280px] flex-col">
      <div className="flex h-[52px] shrink-0 items-center gap-2.5 px-4">
        <LogoMark size={24} />
        <Wordmark />
        <IconButton label="Collapse sidebar" shortcut="[" side="bottom" className="ml-auto max-lg:hidden" onClick={() => onToggleCollapsed()}>
          <PanelLeftClose />
        </IconButton>
        {onNavigate && (
          <IconButton label="Close" className="ml-auto lg:hidden" onClick={onNavigate}>
            <X />
          </IconButton>
        )}
      </div>

      <div className="space-y-3 px-3 pt-1">
        <label className="group/search flex h-9 items-center gap-2 rounded-[10px] bg-white px-2.5 shadow-card ring-1 ring-inset ring-line transition-shadow focus-within:ring-2 focus-within:ring-brand-500">
          <Search className="size-4 shrink-0 text-zinc-400" />
          <input
            ref={searchRef}
            value={ui.search}
            onChange={(e) => patchUi({ search: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                patchUi({ search: '' });
                e.currentTarget.blur();
              }
            }}
            placeholder="Search titles, channels, tags"
            className="min-w-0 flex-1 bg-transparent text-[13px] text-zinc-900 outline-none placeholder:text-zinc-400"
          />
          {ui.search ? (
            <button type="button" aria-label="Clear search" onClick={() => patchUi({ search: '' })} className="text-zinc-400 hover:text-zinc-700">
              <X className="size-3.5" />
            </button>
          ) : (
            <Kbd className="group-focus-within/search:hidden">/</Kbd>
          )}
        </label>

        <Button variant="primary" className="w-full" onClick={onAdd}>
          <Plus /> Add to BrainTube
          <Kbd tone="dark" className="ml-auto">
            N
          </Kbd>
        </Button>

        <div className="space-y-2.5 pt-1">
          <div>
            <Label>Length</Label>
            <Segmented
              ariaLabel="Video length"
              value={ui.duration}
              onChange={(duration) => patchUi({ duration })}
              options={[
                { value: 'ALL', label: 'All' },
                { value: 'SHORT', label: 'Short', icon: <Clock4 /> },
                { value: 'LONG', label: 'Long' },
              ]}
            />
          </div>
          <div>
            <Label>Source</Label>
            <Segmented
              ariaLabel="Source"
              value={ui.source}
              onChange={(source) => patchUi({ source })}
              options={[
                { value: 'all', label: 'All' },
                { value: 'youtube', icon: <Youtube />, title: 'YouTube' },
                { value: 'web', icon: <Globe />, title: 'Web' },
                { value: 'instagram', icon: <Instagram />, title: 'Instagram' },
              ]}
            />
          </div>
        </div>
      </div>

      <div className="mt-4 px-3">
        <button
          type="button"
          onClick={() => patchUi({ savedOpen: !ui.savedOpen })}
          aria-pressed={ui.savedOpen}
          className={cn(
            'flex h-9 w-full items-center gap-2.5 rounded-lg px-2 text-[13px] font-medium transition-colors',
            ui.savedOpen ? 'bg-white text-zinc-900 shadow-card ring-1 ring-zinc-900/5' : 'text-zinc-600 hover:bg-zinc-900/[0.04] hover:text-zinc-900',
          )}
        >
          <BookmarkCheck className={cn('size-[18px]', ui.savedOpen ? 'text-zinc-900' : 'text-zinc-400')} />
          Saved
          <span className="ml-auto flex items-center gap-1.5">
            <CountPill tone={ui.savedOpen ? 'dark' : 'neutral'}>{savedCount}</CountPill>
          </span>
        </button>
      </div>

      <div className="mt-4 flex items-center gap-1 px-4">
        <p className="text-[11px] font-medium text-zinc-400">Channels</p>
        <span className="text-[11px] tabular-nums text-zinc-300">{channels.length}</span>
        <div className="ml-auto flex items-center">
          <IconButton label={view === 'list' ? 'Group by category' : 'Show as list'} size="xs" onClick={() => changeView(view === 'list' ? 'categories' : 'list')}>
            {view === 'list' ? <Layers /> : <List />}
          </IconButton>
          <IconButton label="New category" size="xs" onClick={onNewCategory}>
            <FolderPlus />
          </IconButton>
        </div>
      </div>

      {soloCount > 0 && (
        <div className="mx-3 mt-2 flex items-center gap-2 rounded-lg bg-brand-50 px-2.5 py-1.5 text-xs text-brand-700 ring-1 ring-inset ring-brand-600/15">
          <Crosshair className="size-3.5" />
          Focused on {soloCount} {soloCount === 1 ? 'item' : 'items'}
          <button type="button" onClick={clearSolo} className="ml-auto font-medium hover:underline">
            Show all
          </button>
        </div>
      )}

      <div className="mt-1.5 min-h-0 flex-1 overflow-y-auto px-2 pb-3 scroll-quiet">
        {channels.length === 0 ? (
          <div className="mx-1 mt-2 rounded-xl border border-dashed border-line-strong px-4 py-5 text-center">
            <p className="text-[13px] font-medium text-zinc-700">No channels yet</p>
            <p className="mt-1 text-xs leading-relaxed text-zinc-500">Paste a channel link or @handle to start your feed.</p>
            <Button size="sm" className="mt-3" onClick={onAdd}>
              <Plus /> Follow a channel
            </Button>
          </div>
        ) : view === 'list' ? (
          sortedChannels.map((channel) => <ChannelRow key={channel.id} channel={channel} />)
        ) : (
          groups
            .filter((group) => group.category || group.channels.length)
            .map((group) => (
              <CategoryGroup key={group.id} category={group.category} channels={group.channels} open={!closedGroups.has(group.id)} onToggle={() => toggleGroup(group.id)} />
            ))
        )}
      </div>

      <div className="flex shrink-0 items-center gap-1 border-t border-line/80 px-2 py-2">
        {userMenu}
        {refreshButton}
        <IconButton label="Settings" onClick={() => onOpenSettings('general')}>
          <Settings />
        </IconButton>
      </div>
    </aside>
  );
}
