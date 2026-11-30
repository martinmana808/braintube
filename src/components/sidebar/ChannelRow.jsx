import { useState } from 'react';
import { Ellipsis, FolderInput, Trash2 } from 'lucide-react';
import { cn } from '../../lib/cn';
import { useApp } from '../../data/AppProvider';
import { Avatar } from '../ui/Avatar';
import { CountPill } from '../ui/Badges';
import { Tip } from '../ui/Tip';
import { Menu, MenuContent, MenuItem, MenuLabel, MenuRadioGroup, MenuRadioItem, MenuSeparator, MenuTrigger } from '../ui/Menu';
import { ConfirmDialog } from '../ui/Modal';

/**
 * A channel in the sidebar. Click it to "solo" (show only this channel).
 * Today's unwatched count is green, the rest of the week is grey.
 */
export function ChannelRow({ channel, collapsed = false, indent = false }) {
  const { ui, toggleSoloChannel, channelStats, categories, setChannelCategory, removeChannel } = useApp();
  const [confirm, setConfirm] = useState(false);
  const stats = channelStats[channel.id];
  const soloed = ui.soloChannelIds.includes(channel.id);
  const soloActive = ui.soloChannelIds.length > 0 || ui.soloCategoryIds.length > 0;
  const included = soloed || (channel.categoryId && ui.soloCategoryIds.includes(channel.categoryId));
  const dim = soloActive && !included;

  if (collapsed) {
    return (
      <Tip label={channel.name} side="right">
        <button
          type="button"
          onClick={() => toggleSoloChannel(channel.id)}
          aria-pressed={soloed}
          className={cn('relative mx-auto flex size-10 items-center justify-center rounded-xl transition-all hover:bg-zinc-900/[0.05]', dim && 'opacity-40 grayscale')}
        >
          <Avatar src={channel.thumbnail} name={channel.name} size={26} className={cn(soloed && 'ring-2 ring-brand-500 ring-offset-2 ring-offset-canvas')} />
          {stats?.today > 0 && <span className="absolute right-1.5 top-1.5 size-2 rounded-full bg-brand-500 ring-2 ring-canvas" />}
        </button>
      </Tip>
    );
  }

  return (
    <div
      className={cn(
        'group/row relative flex h-9 items-center gap-2.5 rounded-lg pr-1 transition-[background-color,opacity] duration-150 hover:bg-zinc-900/[0.04]',
        indent ? 'pl-6' : 'pl-2',
        soloed && 'bg-white shadow-card ring-1 ring-zinc-900/5 hover:bg-white',
        dim && 'opacity-45 hover:opacity-100',
      )}
    >
      <button
        type="button"
        onClick={() => toggleSoloChannel(channel.id)}
        aria-pressed={soloed}
        title={soloed ? 'Show all channels' : `Show only ${channel.name}`}
        className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
      >
        <Avatar
          src={channel.thumbnail}
          name={channel.name}
          size={22}
          className={cn('transition-shadow', soloed && 'ring-2 ring-brand-500 ring-offset-1 ring-offset-white')}
        />
        <span className={cn('truncate text-[13px]', soloed ? 'font-medium text-zinc-900' : 'text-zinc-700')}>{channel.name}</span>
      </button>

      <div className="flex shrink-0 items-center gap-1 group-hover/row:hidden group-has-[[data-state=open]]/row:hidden">
        {stats?.today > 0 && (
          <CountPill tone="brand" title="New today, unwatched">
            {stats.today}
          </CountPill>
        )}
        {stats?.week > 0 && <CountPill title="Earlier this week, unwatched">{stats.week}</CountPill>}
      </div>

      <Menu>
        <MenuTrigger asChild>
          <button
            type="button"
            aria-label={`${channel.name} options`}
            className="hidden size-7 shrink-0 items-center justify-center rounded-md text-zinc-500 hover:bg-zinc-900/[0.06] hover:text-zinc-900 group-hover/row:flex data-[state=open]:flex data-[state=open]:bg-zinc-900/[0.06]"
          >
            <Ellipsis className="size-4" />
          </button>
        </MenuTrigger>
        <MenuContent align="end">
          <MenuLabel>
            <span className="flex items-center gap-1.5">
              <FolderInput className="size-3.5" /> Category
            </span>
          </MenuLabel>
          <MenuRadioGroup value={channel.categoryId || 'none'} onValueChange={(value) => setChannelCategory(channel.id, value === 'none' ? null : value)}>
            <MenuRadioItem value="none">No category</MenuRadioItem>
            {categories.map((category) => (
              <MenuRadioItem key={category.id} value={category.id}>
                {category.name}
              </MenuRadioItem>
            ))}
          </MenuRadioGroup>
          <MenuSeparator />
          <MenuItem tone="danger" icon={<Trash2 />} onSelect={() => setConfirm(true)}>
            Unfollow channel
          </MenuItem>
        </MenuContent>
      </Menu>

      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title={`Unfollow ${channel.name}?`}
        description="Its videos leave your Today and Past 7 Days columns. Videos you saved stay in Saved."
        confirmLabel="Unfollow"
        onConfirm={() => removeChannel(channel.id)}
      />
    </div>
  );
}
