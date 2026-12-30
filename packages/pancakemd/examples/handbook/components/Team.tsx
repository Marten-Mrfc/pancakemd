import type { ComponentProps, RenderContext } from "pancakemd";

interface Person {
	name: string;
	role: string;
	ask: string;
	days: string[];
}

const WEEK = ["Mon", "Tue", "Wed", "Thu", "Fri"];

/** Everybody in `content/data/team.yml`, with the days they work. */
export default function Team(_props: ComponentProps, { data }: RenderContext) {
	const people = data.team as Person[];
	return (
		<ul class="team">
			{people.map(({ name, role, ask, days }) => (
				<li>
					<p class="team-name">{name}</p>
					<p class="team-role">{role}</p>
					<p>Ask about: {ask.charAt(0).toLowerCase() + ask.slice(1)}</p>
					<p class="team-days">
						{WEEK.map((day) => (days.includes(day) ? <b>{day}</b> : <s>{day}</s>))}
					</p>
				</li>
			))}
		</ul>
	);
}
