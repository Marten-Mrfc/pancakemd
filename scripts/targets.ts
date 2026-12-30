import { readdirSync } from "node:fs";

export interface Target {
	name: string;
	triple: string;
	os: string;
	cpu: string;
	libc?: string;
	library: string;
}

export const TARGETS: Target[] = [
	{ name: "linux-x64-gnu", triple: "x86_64-unknown-linux-gnu", os: "linux", cpu: "x64", libc: "glibc", library: "libpancakemd_node.so" },
	{ name: "linux-arm64-gnu", triple: "aarch64-unknown-linux-gnu", os: "linux", cpu: "arm64", libc: "glibc", library: "libpancakemd_node.so" },
	{ name: "linux-x64-musl", triple: "x86_64-unknown-linux-musl", os: "linux", cpu: "x64", libc: "musl", library: "libpancakemd_node.so" },
	{ name: "linux-arm64-musl", triple: "aarch64-unknown-linux-musl", os: "linux", cpu: "arm64", libc: "musl", library: "libpancakemd_node.so" },
	{ name: "darwin-x64", triple: "x86_64-apple-darwin", os: "darwin", cpu: "x64", library: "libpancakemd_node.dylib" },
	{ name: "darwin-arm64", triple: "aarch64-apple-darwin", os: "darwin", cpu: "arm64", library: "libpancakemd_node.dylib" },
	{ name: "win32-x64-msvc", triple: "x86_64-pc-windows-msvc", os: "win32", cpu: "x64", library: "pancakemd_node.dll" },
];

export const SCOPE = "@pancakemd";

/** What `scripts/compile.ts --machine-code` made for a system, for the file of a release on GitHub. */
export function machineCodeIn(folder: string): string[] {
	return readdirSync(folder).filter((file) => file.endsWith(".aot"));
}

/** What `scripts/compile.ts --program` makes: PancakeMD and the parts of Bun that it needs, in one file. */
export function programName(platform: string): string {
	return platform === "win32" ? "pancakemd.exe" : "pancakemd";
}

/** The package with Bun for a system, for when PancakeMD has no program of its own there. */
export function bunPackage({ os, cpu, libc }: Target): string {
	const system = os === "win32" ? "windows" : os;
	return `@oven/bun-${system}-${cpu === "arm64" ? "aarch64" : cpu}${libc === "musl" ? "-musl" : ""}`;
}
