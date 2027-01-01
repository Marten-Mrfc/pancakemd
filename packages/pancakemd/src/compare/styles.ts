/** Written into the pages themselves, because only a comparison has them. */
export const STYLES = `
[data-change] [data-change="added"]{box-shadow:-4px 0 0 var(--pc-success)}
[data-change] [data-change="changed"]{box-shadow:-4px 0 0 var(--pc-warning)}
[data-change] [data-change="removed"]{box-shadow:-4px 0 0 var(--pc-danger)}
[data-change="added"]{box-shadow:-10px 0 0 var(--pc-bg),-13px 0 0 var(--pc-success)}
[data-change="changed"]{box-shadow:-10px 0 0 var(--pc-bg),-13px 0 0 var(--pc-warning)}
[data-change="removed"]{box-shadow:-10px 0 0 var(--pc-bg),-13px 0 0 var(--pc-danger);opacity:.65;text-decoration:line-through;text-decoration-color:var(--pc-danger)}
[data-change] .pc-line[data-change]{display:block;box-shadow:none}
.pc-line[data-change="added"]{background:var(--pc-success-soft)}
.pc-line[data-change="removed"]{background:var(--pc-danger-soft);user-select:none}
[data-change] ins{background:var(--pc-success-soft);color:inherit;text-decoration:underline;text-decoration-color:var(--pc-success);text-underline-offset:.2em}
[data-change] del{background:var(--pc-danger-soft);color:var(--pc-muted);text-decoration-color:var(--pc-danger)}
.pc-main .pc-change{position:absolute;inset-inline-start:-1.5rem;translate:-50% .3rem;min-inline-size:1.25rem;padding-inline:.3rem;border-radius:1rem;background:var(--pc-strong);color:var(--pc-bg);font:600 .75rem/1.25rem var(--pc-font);text-align:center;text-decoration:none;scroll-margin-block-start:7rem}
.pc-main .pc-change:target{background:var(--pc-accent-solid);color:var(--pc-on-accent)}
.pc-content,.pc-page-head{position:relative}
.pc-was{margin-block:.5rem;font-size:var(--pc-text-sm)}
.pc-was>summary{cursor:pointer;color:var(--pc-muted)}
.pc-was>:not(summary){opacity:.65}
.pc-changes{position:fixed;z-index:50;inset-block-end:1rem;inset-inline:1rem;inline-size:fit-content;margin-inline:auto;display:flex;align-items:baseline;gap:.75rem;padding:.5rem 1rem;border:1px solid var(--pc-border-strong);border-radius:var(--pc-radius-l);background:var(--pc-overlay);color:var(--pc-text);font-size:var(--pc-text-sm);white-space:nowrap}
.pc-changes p{margin:0;font-weight:600}
.pc-changes a{color:var(--pc-accent-text)}
.pc-changes>small{overflow:hidden;color:var(--pc-muted);text-overflow:ellipsis}
.pc-changes summary{cursor:pointer}
.pc-changes ul{position:absolute;inset-block-end:calc(100% + .5rem);inset-inline:0;max-block-size:50vh;margin:0;padding:.75rem 1rem;overflow:auto;border:1px solid var(--pc-border-strong);border-radius:var(--pc-radius-l);background:var(--pc-overlay);list-style:none;white-space:normal}
.pc-changes li{padding-block:.2rem}
.pc-changes li>span{display:inline-block;min-inline-size:5rem;color:var(--pc-muted)}
@media (width<48rem){.pc-main .pc-change{inset-inline:auto 0;translate:0 -50%}.pc-changes{inline-size:auto;justify-content:space-between}.pc-changes>small{display:none}}
html{scroll-padding-block-end:5rem}
.pc-seen{display:none}
@media print{.pc-changes,.pc-change{display:none}}
`;
