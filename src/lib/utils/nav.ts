import CalendarDays from '@lucide/svelte/icons/calendar-days';
import ChartLine from '@lucide/svelte/icons/chart-line';
import Dumbbell from '@lucide/svelte/icons/dumbbell';
import LayoutDashboard from '@lucide/svelte/icons/layout-dashboard';
import Library from '@lucide/svelte/icons/library';
import ListTree from '@lucide/svelte/icons/list-tree';
import Medal from '@lucide/svelte/icons/medal';
import Settings from '@lucide/svelte/icons/settings';
import Trophy from '@lucide/svelte/icons/trophy';
import User from '@lucide/svelte/icons/user';
import Users from '@lucide/svelte/icons/users';

type Group = {
	title: string;
	items: { href: string; label: string; icon: typeof Users; coachOnly?: boolean }[];
};

export const NAV: Group[] = [
	{
		title: 'Coaching',
		items: [{ href: '/athletes', label: 'Athletes', icon: Users, coachOnly: true }]
	},
	{
		title: 'Overview',
		items: [{ href: '/', label: 'Dashboard', icon: LayoutDashboard }]
	},
	{
		title: 'Training',
		items: [
			{ href: '/calendar', label: 'Training calendar', icon: CalendarDays },
			{ href: '/blocks', label: 'Training blocks', icon: ListTree },
			{ href: '/sessions', label: 'Workout sessions', icon: Dumbbell },
			{ href: '/exercises', label: 'Exercise library', icon: Library, coachOnly: true }
		]
	},
	{
		title: 'Performance',
		items: [
			{ href: '/analytics', label: 'Analytics', icon: ChartLine },
			{ href: '/records', label: 'Personal records', icon: Medal },
			{ href: '/competitions', label: 'Competition history', icon: Trophy }
		]
	},
	{
		title: 'Account',
		items: [
			{ href: '/profile', label: 'Profile', icon: User },
			{ href: '/settings', label: 'Settings', icon: Settings }
		]
	}
];

/**
 * The phone's bottom bar: some of the same places, under shorter names. `href` is the section a tab
 * stands for, `to` where it leads.
 */
export const TABS = Object.entries({
	'/': 'Dashboard',
	'/blocks': 'Training',
	'/analytics': 'Analytics',
	'/calendar': 'Calendar'
}).map(([href, label]) => ({
	...NAV.flatMap((g) => g.items).find((i) => i.href === href)!,
	label,
	// Training opens the list of blocks, not the current one.
	to: href === '/blocks' ? '/blocks/overview' : href
}));

export const isActive = (href: string, path: string) =>
	href === '/' ? path === '/' : path === href || path.startsWith(`${href}/`);

/** First and last name initials, for avatars. */
export function initials(name: string) {
	const words = name.trim().split(/\s+/);
	return [words[0], words.length > 1 ? words.at(-1) : '']
		.map((w) => w?.[0]?.toUpperCase() ?? '')
		.join('');
}
