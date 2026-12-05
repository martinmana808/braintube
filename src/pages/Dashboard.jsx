import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { Dialog } from 'radix-ui';
import { BookmarkCheck, CalendarDays, CloudOff, Menu as MenuIcon, Plus, SearchX, Smartphone, Sun, TriangleAlert, X, Youtube } from 'lucide-react';
import { cn } from '../lib/cn';
import { importWithReload } from '../lib/importWithReload';
import { readJSON, writeJSON } from '../lib/storage';
import { useApp } from '../data/AppProvider';
import { Sidebar } from '../components/sidebar/Sidebar';
import { Column, EmptyState } from '../components/feed/Column';
import { Button, IconButton } from '../components/ui/Button';
import { TagChip } from '../components/ui/Badges';
import { LogoMark, Wordmark } from '../components/ui/Logo';

// Loaded on first use, to keep the first load small (the service worker caches
// these chunks too, so they still open offline).
const Viewer = lazy(() => importWithReload(() => import('../components/viewer/Viewer')).then((m) => ({ default: m.Viewer })));
const AddDialog = lazy(() => importWithReload(() => import('../components/dialogs/AddDialog')).then((m) => ({ default: m.AddDialog })));
const CategoryDialog = lazy(() => importWithReload(() => import('../components/dialogs/CategoryDialog')).then((m) => ({ default: m.CategoryDialog })));
const SettingsDialog = lazy(() => importWithReload(() => import('../components/dialogs/SettingsDialog')).then((m) => ({ default: m.SettingsDialog })));

/** True from the first time `open` is true: mount a lazy dialog then, and keep it for its closing animation. */
function useOpenedOnce(open) {
  const [opened, setOpened] = useState(open);
  if (open && !opened) setOpened(true);
  return opened || open;
}

const COLLAPSED_KEY = 'bt:v2:sidebar-collapsed';

function isTyping(target) {
  const tag = target?.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable;
}

function Banner({ tone = 'neutral', icon, children }) {
  return (
    <div
      className={cn(
        'mx-2 mb-2 flex items-center gap-2 rounded-xl px-3 py-2 text-[12.5px] ring-1 ring-inset lg:mx-0',
        tone === 'neutral' && 'bg-white text-zinc-600 ring-line',
        tone === 'warn' && 'bg-amber-50 text-amber-900 ring-amber-600/15',
      )}
    >
      <span className="shrink-0 [&_svg]:size-4">{icon}</span>
      <span className="min-w-0 flex-1">{children}</span>
    </div>
  );
}

export function Dashboard() {
  const { columns, ui, patchUi, loaded, online, pendingWrites, quotaExceeded, savedTags, savedItemsReady, channels } = useApp();

  const [collapsed, setCollapsed] = useState(() => readJSON(COLLAPSED_KEY, false));
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [categoryOpen, setCategoryOpen] = useState(false);
  const [settings, setSettings] = useState({ open: false, tab: 'general' });
  const [viewer, setViewer] = useState(null);
  const addMounted = useOpenedOnce(addOpen);
  const categoryMounted = useOpenedOnce(categoryOpen);
  const settingsMounted = useOpenedOnce(settings.open);
  const searchRef = useRef(null);

  const anyDialog = Boolean(viewer) || addOpen || categoryOpen || settings.open || drawerOpen;
  const filtersActive = Boolean(ui.search.trim()) || ui.duration !== 'ALL' || ui.source !== 'all' || ui.soloChannelIds.length > 0 || ui.soloCategoryIds.length > 0;

  const setCollapsedPersist = useCallback((next) => {
    setCollapsed(next);
    writeJSON(COLLAPSED_KEY, next);
  }, []);

  const focusSearch = useCallback(() => {
    if (window.matchMedia('(max-width: 1023px)').matches) setDrawerOpen(true);
    else if (collapsed) setCollapsedPersist(false);
    setTimeout(() => searchRef.current?.focus(), 60);
  }, [collapsed, setCollapsedPersist]);

  const openSettings = useCallback((tab = 'general') => {
    setDrawerOpen(false);
    setSettings({ open: true, tab });
  }, []);

  const openAdd = useCallback(() => {
    setDrawerOpen(false);
    setAddOpen(true);
  }, []);

  // Global shortcuts
  useEffect(() => {
    const onKey = (event) => {
      if (anyDialog || event.metaKey || event.ctrlKey || event.altKey || isTyping(event.target)) return;
      if (event.key === '/') {
        event.preventDefault();
        focusSearch();
      } else if (event.key === 'n') {
        event.preventDefault();
        setAddOpen(true);
      } else if (event.key === 'S') {
        patchUi({ savedOpen: !ui.savedOpen });
      } else if (event.key === '[') {
        setCollapsedPersist(!collapsed);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [anyDialog, focusSearch, patchUi, ui.savedOpen, collapsed, setCollapsedPersist]);

  useEffect(() => {
    const fresh = columns.today.filter((e) => !e.seen).length;
    document.title = fresh ? `(${fresh}) BrainTube` : 'BrainTube';
  }, [columns.today]);

  const opener = (title) => (entry, list) => {
    const index = list.findIndex((e) => e.key === entry.key);
    if (index >= 0) setViewer({ title, list, index });
  };

  const noMatches = <EmptyState icon={<SearchX />} title="Nothing matches your filters" />;

  const sidebarProps = {
    onAdd: openAdd,
    onNewCategory: () => {
      setDrawerOpen(false);
      setCategoryOpen(true);
    },
    onOpenSettings: openSettings,
    searchRef,
  };

  const columnClass = 'w-[88vw] shrink-0 snap-start sm:w-[420px] lg:w-auto lg:min-w-[300px] lg:flex-1 lg:shrink';

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-canvas">
      {/* Desktop sidebar */}
      <div className="hidden shrink-0 lg:block">
        <Sidebar
          {...sidebarProps}
          collapsed={collapsed}
          onToggleCollapsed={(focus) => {
            if (focus === true) focusSearch();
            else setCollapsedPersist(!collapsed);
          }}
        />
      </div>

      {/* Mobile drawer */}
      <Dialog.Root open={drawerOpen} onOpenChange={setDrawerOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-40 bg-zinc-950/20 backdrop-blur-[2px] data-[state=closed]:animate-fade-out data-[state=open]:animate-fade-in lg:hidden" />
          <Dialog.Content
            aria-describedby={undefined}
            className="fixed inset-y-0 left-0 z-40 bg-canvas shadow-pop outline-none data-[state=closed]:animate-slide-out-left data-[state=open]:animate-slide-in-left lg:hidden"
          >
            <Dialog.Title className="sr-only">Menu</Dialog.Title>
            <Sidebar {...sidebarProps} collapsed={false} onToggleCollapsed={() => {}} onNavigate={() => setDrawerOpen(false)} />
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      <main className="flex min-w-0 flex-1 flex-col lg:py-2 lg:pr-2">
        {/* Mobile top bar */}
        <div className="flex h-14 shrink-0 items-center gap-2 px-3 lg:hidden">
          <IconButton label="Menu" tooltip={false} onClick={() => setDrawerOpen(true)}>
            <MenuIcon />
          </IconButton>
          <LogoMark size={22} />
          <Wordmark />
          <Button size="sm" variant="primary" className="ml-auto" onClick={() => setAddOpen(true)}>
            <Plus /> Add
          </Button>
        </div>

        {!online && (
          <Banner icon={<CloudOff />}>
            You're offline. Everything you do is kept on this device{pendingWrites ? ` (${pendingWrites} change${pendingWrites === 1 ? '' : 's'} waiting)` : ''} and syncs when you're back.
          </Banner>
        )}
        {online && quotaExceeded && (
          <Banner tone="warn" icon={<TriangleAlert />}>
            YouTube's daily quota is used up. Your feed refreshes again after midnight Pacific time.
          </Banner>
        )}

        <div className="flex min-h-0 flex-1 overflow-hidden bg-white shadow-panel lg:rounded-2xl">
          <div className="flex min-w-0 flex-1 snap-x snap-mandatory divide-x divide-line/70 overflow-x-auto scroll-quiet lg:snap-none">
            <Column
              className={columnClass}
              title="Today"
              icon={<Sun />}
              entries={columns.today}
              bin={columns.bin}
              loading={!loaded}
              onOpen={opener('Today')}
              empty={
                channels.length === 0 ? (
                  <EmptyState
                    icon={<Youtube />}
                    title="Follow your first channel"
                    action={
                      <Button size="sm" variant="primary" onClick={() => setAddOpen(true)}>
                        <Plus /> Add a channel
                      </Button>
                    }
                  >
                    Paste a channel link or @handle. Only the channels you choose show up here.
                  </EmptyState>
                ) : filtersActive ? (
                  noMatches
                ) : (
                  <EmptyState icon={<Sun />} title="Nothing new today">
                    New uploads from your channels land here.
                  </EmptyState>
                )
              }
            />
            <Column
              className={columnClass}
              title="Past 7 days"
              icon={<CalendarDays />}
              entries={columns.past}
              loading={!loaded}
              onOpen={opener('Past 7 days')}
              empty={filtersActive ? noMatches : <EmptyState icon={<CalendarDays />} title="A quiet week">Nothing else from the last seven days.</EmptyState>}
            />
            {ui.savedOpen && (
              <Column
                className={columnClass}
                title="Saved"
                icon={<BookmarkCheck />}
                context="saved"
                showWatchFilter={false}
                entries={columns.saved}
                loading={!loaded}
                onOpen={opener('Saved')}
                headerActions={
                  <IconButton label="Hide Saved" shortcut="⇧S" size="sm" onClick={() => patchUi({ savedOpen: false })}>
                    <X />
                  </IconButton>
                }
                toolbar={
                  <>
                    {!savedItemsReady && (
                      <div className="mx-3 mt-3 rounded-xl bg-amber-50 px-3 py-2.5 text-[12.5px] leading-relaxed text-amber-900 ring-1 ring-inset ring-amber-600/15">
                        Run the new database migration to save web pages and Instagram posts.{' '}
                        <button type="button" className="font-medium underline underline-offset-2" onClick={() => openSettings('iphone')}>
                          How
                        </button>
                      </div>
                    )}
                    {savedTags.length > 0 && (
                      <div className="flex shrink-0 gap-1.5 overflow-x-auto border-b border-line/70 px-4 py-2.5 scroll-quiet">
                        {savedTags.map(({ tag, count }) => {
                          const active = ui.tagFilter.includes(tag);
                          return (
                            <TagChip
                              key={tag}
                              active={active}
                              count={count}
                              onClick={() =>
                                patchUi((prev) => ({ tagFilter: active ? prev.tagFilter.filter((t) => t !== tag) : [...prev.tagFilter, tag] }))
                              }
                            >
                              {tag}
                            </TagChip>
                          );
                        })}
                        {ui.tagFilter.length > 0 && (
                          <button type="button" onClick={() => patchUi({ tagFilter: [] })} className="shrink-0 px-1 text-[11.5px] font-medium text-zinc-500 hover:text-zinc-900">
                            Clear
                          </button>
                        )}
                      </div>
                    )}
                  </>
                }
                empty={
                  filtersActive || ui.tagFilter.length ? (
                    noMatches
                  ) : (
                    <EmptyState
                      icon={<BookmarkCheck />}
                      title="Nothing saved yet"
                      action={
                        <Button size="sm" onClick={() => openSettings('iphone')}>
                          <Smartphone /> Set up iPhone sharing
                        </Button>
                      }
                    >
                      Save videos with the bookmark, or send links here from any app on your iPhone.
                    </EmptyState>
                  )
                }
              />
            )}
          </div>
        </div>
      </main>

      <Suspense fallback={null}>
        {addMounted && <AddDialog open={addOpen} onOpenChange={setAddOpen} />}
        {categoryMounted && <CategoryDialog open={categoryOpen} onOpenChange={setCategoryOpen} />}
        {settingsMounted && (
          <SettingsDialog open={settings.open} initialTab={settings.tab} onOpenChange={(open) => setSettings((s) => ({ ...s, open }))} />
        )}
        {viewer && <Viewer key={`${viewer.title}:${viewer.list[viewer.index]?.key}`} session={viewer} onClose={() => setViewer(null)} />}
      </Suspense>
    </div>
  );
}
