use super::*;
use std::collections::HashMap;
use std::path::Path;

struct Output {
    body: Fragment,
    headings: Vec<Heading>,
    images: Vec<Image>,
    errors: Vec<String>,
    found: Collected,
}

fn render_in(dir: &Path, images: bool, src: &str) -> Output {
    render_with(dir, images, None, src)
}

fn render_with(dir: &Path, images: bool, quotes: Option<Quotes>, src: &str) -> Output {
    let vars: Variables = HashMap::from([("latest".into(), "1.0".into())]);
    let math = &Math::new(&BTreeMap::from([("R".into(), r"\mathbb{R}".into())])).unwrap();
    let ctx = Context {
        words: &Default::default(),
        source: "docs/page.mdx",
        base: "/",
        vars: &vars,
        glossary: &glossary::Index::default(),
        highlight: false,
        code_links: &CodeLinks::default(),
        math: Some(math),
        quotes,
        route: "/docs/page/",
        mdx: true,
        content: &Content::new(dir),
        images,
        title: Some("Page"),
        first_line: 1,
        marks_terms: false,
        only_formatting: false,
    };
    let (body, mut found) = convert(src, &ctx);
    Output {
        body,
        headings: std::mem::take(&mut found.headings),
        images: std::mem::take(&mut found.images),
        errors: found
            .diagnostics
            .iter()
            .map(|d| format!("{}: {}", d.line.unwrap_or(0), d.text()))
            .collect(),
        found,
    }
}

fn render(src: &str) -> Output {
    render_in(Path::new("."), false, src)
}

fn html(src: &str) -> String {
    let out = render(src);
    assert!(out.errors.is_empty(), "{:?}", out.errors);
    out.body.html.trim().to_string()
}

#[test]
fn container_directive_becomes_component_with_markdown_children() {
    let out = render(":::info[Heads up]{open}\nSome **bold** text.\n\n- a\n- b\n:::\n");
    assert!(out.errors.is_empty(), "{:?}", out.errors);
    assert_eq!(out.body.slots.len(), 1);
    let c = &out.body.slots[0];
    assert_eq!(c.name, "info");
    assert_eq!(c.kind, Kind::Directive);
    assert_eq!(c.props["label"], "Heads up");
    let children = c.children.as_ref().unwrap();
    assert!(children.html.contains("<strong>bold</strong>"));
    assert!(children.html.contains("<li>a</li>"));
}

#[test]
fn jsx_block_with_inline_children() {
    let out = render("<Tabs syncKey=\"os\">\n  <Tab label=\"Windows\">Press :kbd[Ctrl+L] now.</Tab>\n</Tabs>\n");
    assert!(out.errors.is_empty(), "{:?}", out.errors);
    let tabs = &out.body.slots[0];
    assert_eq!(tabs.name, "Tabs");
    let tab = &tabs.children.as_ref().unwrap().slots[0];
    assert_eq!(tab.name, "Tab");
    let inner = tab.children.as_ref().unwrap();
    assert_eq!(inner.html, format!("Press {SLOT} now."));
    assert_eq!(inner.slots[0].name, "kbd");
    assert_eq!(inner.slots[0].props["label"], "Ctrl+L");
}

#[test]
fn jsx_block_with_markdown_between_blank_lines() {
    let out = render("<Steps>\n\n1. First\n2. Second\n\n</Steps>\n");
    assert!(out.errors.is_empty(), "{:?}", out.errors);
    let steps = &out.body.slots[0];
    assert!(steps.children.as_ref().unwrap().html.contains("<ol>"));
}

#[test]
fn headings_get_ids_and_toc() {
    let out = render("## Hello World\n\n### Sub `code`\n\n## Hello World\n");
    let slugs: Vec<_> = out.headings.iter().map(|h| h.slug.as_str()).collect();
    assert_eq!(slugs, ["hello-world", "sub-code", "hello-world-1"]);
    assert!(out.body.html.contains("<h2 id=\"hello-world\">"));
}

#[test]
fn code_blocks_are_slots_and_ignore_directives() {
    let out = render("```md\n:::info\nnot a directive\n:::\n```\n");
    assert_eq!(out.body.slots.len(), 1);
    assert_eq!(out.body.slots[0].kind, Kind::Code);
    assert_eq!(out.body.slots[0].props["lang"], "md");
    assert!(out.body.slots[0].props["code"].as_str().unwrap().contains(":::info"));
}

#[test]
fn links_and_vars() {
    let out = render("[Next](../guide/02-x.mdx#part) and [D](https://x/:var[latest]) ![i](./a.png)");
    assert!(out.body.html.contains("href=\"/guide/x/#part\""));
    assert!(out.body.html.contains("href=\"https://x/1.0\""));
    assert!(out.body.html.contains("src=\"/docs/a.png\""));
}

#[test]
fn math_becomes_mathml() {
    let inline = html("Costs $5 and $10, but $a_i < b$ and \\$x$.");
    assert_eq!(inline.matches("<math>").count(), 1, "{inline}");
    assert!(
        inline.contains("Costs $5 and $10") && inline.contains("a_i &lt; b</annotation>"),
        "{inline}"
    );
    let block = html("$$\n\\frac{a}{\\R}\n$$\n\n```math\nx^2\n```");
    assert_eq!(
        block
            .matches("<span class=\"pc-math\"><math display=\"block\">")
            .count(),
        2,
        "{block}"
    );
    assert!(block.contains("ℝ"));
    let wrong = render("Text\n\n$\\nope{<}$");
    assert!(
        wrong.body.html.contains("<code>\\nope{&lt;}</code>"),
        "{}",
        wrong.body.html
    );
    assert_eq!(
        wrong.errors,
        ["3: cannot read this formula: Unknown command \"\\nope\"."]
    );
}

#[test]
fn inline_code_takes_a_language() {
    let vars = Variables::new();
    let names = BTreeMap::from([
        ("lamp".to_string(), "lamps.md#on".to_string()),
        ("here".to_string(), "page.md".to_string()),
    ]);
    let ctx = Context {
        words: &Default::default(),
        source: "page.md",
        base: "/",
        vars: &vars,
        glossary: &glossary::Index::default(),
        highlight: true,
        code_links: &CodeLinks::new(&names, "/"),
        math: None,
        quotes: None,
        route: "/page/",
        mdx: false,
        content: &Content::new("."),
        images: false,
        title: None,
        only_formatting: false,
        first_line: 1,
        marks_terms: false,
    };
    let html = |src: &str| convert(src, &ctx).0.html.trim().to_string();
    let plain = "<p><code>a</code>{lang=} b</p>";
    assert_eq!(html("`a`{lang=} b"), plain);
    let coloured = html("Use `const a`{lang=ts} or `const a`{:ts}.");
    assert_eq!(
        coloured.matches("<span class=\"pc-k\">const</span>").count(),
        2,
        "{coloured}"
    );
    assert!(coloured.contains("</code> or <code>") && coloured.ends_with("</code>.</p>"));
    assert_eq!(
        html("`lamp()` [`lamp`](x.md) `here`"),
        "<p><a href=\"/lamps/#on\"><code>lamp()</code></a> <a href=\"/x/\"><code>lamp</code></a> <code>here</code></p>"
    );
    let block = convert("```ts\nlamp(); lamp(); // lamp\n```", &ctx).0;
    let shown = block.slots[0].props["html"].as_str().unwrap();
    assert_eq!(shown.matches("<a href=\"/lamps/#on\">lamp</a>").count(), 1, "{shown}");
}

#[test]
fn highlights_do_not_cross_other_formatting() {
    assert_eq!(html("*a ==b* c *d== e*"), "<p><em>a ==b</em> c <em>d== e</em></p>");
    assert_eq!(
        html("==*a* **b**=="),
        "<p><mark><em>a</em> <strong>b</strong></mark></p>"
    );
}

#[test]
fn typography_leaves_code_alone() {
    let render = |src: &str| render_with(Path::new("."), false, Some(Quotes::of("en")), src);
    let show = |src: &str| render(src).body.html.trim().to_string();
    assert_eq!(
        show("Say \"**hi**\" & it's `\"x\"`"),
        "<p>Say “<strong>hi</strong>” &amp; it’s <code>\"x\"</code></p>"
    );
    assert_eq!(show("<code>\"a\"</code> \"b\""), "<p><code>\"a\"</code> “b”</p>");
    let found = render("## What's \"new\"");
    assert_eq!(
        (found.headings[0].slug.as_str(), found.headings[0].text.as_str()),
        ("whats-new", "What’s “new”")
    );
    assert!(found.headings[0].label.is_none());
}

#[test]
fn definition_lists() {
    assert_eq!(
        html("Lamp\n: Gives **light**.\n\nDimmer\n: Less :badge[light]"),
        "<dl>\n<dt>Lamp</dt>\n<dd>Gives <strong>light</strong>.</dd>\n<dt>Dimmer</dt>\n<dd>Less \u{E000}</dd>\n</dl>"
    );
}

#[test]
fn a_directive_below_a_paragraph_is_not_a_definition() {
    assert_eq!(
        html("Text\n\n:badge[New] more\n\n:) smile\n\nLine\n:badge[New]"),
        "<p>Text</p>\n<p>\u{E000} more</p>\n<p>:) smile</p>\n<p>Line\n\u{E000}</p>"
    );
    assert_eq!(
        html("- a\n\n  :badge[b]\n\n      :c"),
        "<ul>\n<li>\n<p>a</p>\n<p>\u{E000}</p>\n\u{E000}</li>\n</ul>"
    );
    assert_eq!(html("<pre>\n:x\n</pre>"), "<pre>\n:x\n</pre>");
}

#[test]
fn images_inside_alt_text_only_add_their_words() {
    assert_eq!(
        html("*a ![one ![two](b.png) [three](c.md)](https://x.y/a.png) b*"),
        "<p><em>a <img src=\"https://x.y/a.png\" alt=\"one two three\" loading=\"lazy\" decoding=\"async\"> b</em></p>"
    );
}

#[test]
fn large_attribute_values_are_read_whole() {
    let row = "{ name: 'a > b', type: `x` },";
    let out = render(&format!("<Table\n  content={{[{}]}}\n/>\n\nafter\n", row.repeat(4000)));
    assert!(out.errors.is_empty(), "{:?}", out.errors);
    assert_eq!(out.body.slots.len(), 1);
    assert_eq!(out.body.slots[0].props["content"].as_array().map(Vec::len), Some(4000));
}

#[test]
fn jsx_comments_disappear_over_several_lines() {
    assert_eq!(html("{/*\none\n\ntwo\n*/}\n\na {/* b\nc */}d"), "<p>a d</p>");
}

#[test]
fn local_images_get_sizes_and_webp_sources() {
    let dir = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../examples/kitchen-sink/content");
    let out = render_in(
        &dir,
        true,
        "![The \"panel\"](../images/panel.png) ![x](https://x/y.png)",
    );
    assert!(out.body.html.contains("<picture><source type=\"image/webp\""));
    assert!(
        out.body
            .html
            .contains("alt=\"The &quot;panel&quot;\" width=\"1200\" height=\"675\"")
    );
    assert!(
        out.body
            .html
            .contains("<img src=\"https://x/y.png\" alt=\"x\" loading=\"lazy\"")
    );
    assert_eq!(out.images.len(), 1);
    assert_eq!(out.images[0].source, "images/panel.png");
}

#[test]
fn highlight_mark() {
    let out = render("Some ==marked== text");
    assert!(out.body.html.contains("<mark>marked</mark>"));
}

#[test]
fn labels_keep_their_formatting() {
    let out = render(":::warning[Use **bold** and :kbd[Enter]]\nx\n:::\n\n:cmd[/say *hi*] :badge[New]\n");
    let aside = &out.body.slots[0];
    assert_eq!(aside.props["label"], "Use bold and Enter");
    let label = aside.label.as_ref().unwrap();
    assert_eq!(label.html, format!("Use <strong>bold</strong> and {SLOT}"));
    assert_eq!(label.slots[0].name, "kbd");
    assert_eq!(out.body.slots[1].props["label"], "/say *hi*");
    assert!(out.body.slots[1].label.is_none());
    assert!(out.body.slots[2].label.is_none());
    let list_like = render(":::tip[1. Install]\nx\n:::\n");
    assert_eq!(list_like.body.slots[0].props["label"], "1. Install");
}

#[test]
fn a_table_without_a_title_above_its_first_column_names_its_rows() {
    let html = render("|  | Free | Pro |\n|:--|--|--:|\n| Lamps | 5 | **50** |\n|  | a | b |\n")
        .body
        .html;
    assert!(html.contains("<td style=\"text-align: left\"></td><th>Free</th><th style=\"text-align: right\">Pro</th>"));
    assert!(html.contains("<th scope=\"row\" style=\"text-align: left\">Lamps</th><td>5</td>"));
    assert!(html.contains("<td style=\"text-align: right\"><strong>50</strong></td>"));
    assert!(html.contains("<td style=\"text-align: left\"></td><td>a</td>"));
    assert!(
        !render("| Name | Free |\n|--|--|\n| Lamps | 5 |\n")
            .body
            .html
            .contains("scope")
    );
}

#[test]
fn inline_labels_can_contain_formatting() {
    let out = render("Read :spoiler[the **last** `page`] now, *not :kbd[a]*.\n");
    assert_eq!(
        out.body.html.trim(),
        format!("<p>Read {SLOT} now, <em>not {SLOT}</em>.</p>")
    );
    assert_eq!(out.body.slots[0].props["label"], "the last page");
    let table = render("| a | b |\n|--|--|\n| :kbd[x] | :badge[**y**] z |\n");
    assert!(table.body.html.contains(&format!("<td>{SLOT}</td><td>{SLOT} z</td>")));
}

#[test]
fn heading_text_is_what_the_reader_sees() {
    let out = render("## Press :kbd[Ctrl+K]\n\n## A **b** [c](https://x.y) {#own-id}\n\n## Own :badge[x] {#own-id}\n");
    assert_eq!(out.headings[0].slug, "press-ctrl-k");
    assert_eq!(out.headings[0].text, "Press Ctrl+K");
    assert_eq!(out.headings[0].label.as_ref().unwrap().slots.len(), 1);
    assert_eq!(out.headings[1].slug, "own-id");
    assert_eq!(out.headings[1].text, "A b c");
    assert_eq!(out.headings[1].label.as_ref().unwrap().html, "A <strong>b</strong> c");
    assert!(out.body.html.contains("<h2 id=\"own-id\">A <strong>b"));
    assert!(out.body.html.contains(&format!(
        "<h2 id=\"press-ctrl-k\"><a class=\"pc-anchor\" href=\"#press-ctrl-k\">Press {SLOT}</a></h2>"
    )));
    assert!(!out.body.html.contains("{#"));
    let others = render("## One { #a }\n\n## Two {/*b*/}\n\n## Three {#c .wide}\n\n## Four {x}\n");
    let ids: Vec<&str> = others.headings.iter().map(|h| h.slug.as_str()).collect();
    assert_eq!(ids, ["a", "b", "c", "four-x"]);
    assert_eq!(others.headings[1].text, "Two");
    assert_eq!(out.errors, ["5: the id #own-id is used twice"]);
}

#[test]
fn github_alerts_become_asides() {
    let out = render("> [!NOTE]\n> Hi **you**\n\n> [!IMPORTANT]\n> - a\n\n> plain\n");
    assert_eq!(out.body.slots[0].name, "note");
    assert!(
        out.body.slots[0]
            .children
            .as_ref()
            .unwrap()
            .html
            .contains("<strong>you</strong>")
    );
    assert_eq!(out.body.slots[1].name, "important");
    assert!(out.body.html.contains("<blockquote>"));
}

#[test]
fn footnotes_move_to_the_end_in_order_of_use() {
    let out = render("B[^b] a[^a] b[^b]\n\n[^a]: Note :kbd[A]\n\n[^b]: Second\n\nLast paragraph.\n\n[^c]: Unused\n");
    let html = &out.body.html;
    assert!(html.contains("id=\"fnref-1\" href=\"#fn-1\"") && html.contains("id=\"fnref-1-2\" href=\"#fn-1\""));
    let end = &html[html.find("<section").unwrap()..];
    assert!(html.find("Last paragraph").unwrap() < html.find("<section").unwrap());
    assert!(end.find("Second").unwrap() < end.find("Note").unwrap());
    assert!(end.contains("href=\"#fnref-1-2\""));
    assert_eq!(out.body.slots.len(), 1);
    assert_eq!(out.errors, ["9: the footnote [^c] is never used"]);
}

#[test]
fn links_do_not_run_scripts() {
    let out = render("[a](javascript:run()) [b](<Java\u{9}Script:run()>) [c](/javascript/)");
    assert_eq!(out.body.html.matches("href=\"#\"").count(), 2, "{}", out.body.html);
    assert!(out.body.html.contains("href=\"/javascript/\""));
    assert_eq!(out.errors.len(), 2);
    assert!(html("<a href=\"javascript:run()\">x</a>").contains("javascript:run()"));
}

#[test]
fn bare_urls_become_links() {
    assert_eq!(
        html("See https://a.dev/x_y_z?a=1&b=2. Or www.b.dev!"),
        "<p>See <a href=\"https://a.dev/x_y_z?a=1&amp;b=2\">https://a.dev/x_y_z?a=1&amp;b=2</a>. \
         Or <a href=\"https://www.b.dev\">www.b.dev</a>!</p>"
    );
    assert_eq!(
        html("[https://a.dev](https://a.dev) `https://a.dev`"),
        "<p><a href=\"https://a.dev\">https://a.dev</a> <code>https://a.dev</code></p>"
    );
}

#[test]
fn task_lists_have_names() {
    let out = html("- [x] a\n- [ ] b\n");
    assert!(out.contains("<li class=\"pc-task\"><input type=\"checkbox\" disabled checked aria-label=\"Done\">"));
    assert!(out.contains("aria-label=\"Not done\""));
}

#[test]
fn marks_span_formatting_and_never_leak() {
    assert_eq!(
        html("a ==b **c** d== e"),
        "<p>a <mark>b <strong>c</strong> d</mark> e</p>"
    );
    assert_eq!(html("a == b and c ==d"), "<p>a == b and c ==d</p>");
    assert_eq!(html("**a ==b** c=="), "<p><strong>a ==b</strong> c==</p>");
}

#[test]
fn comments_are_not_published() {
    assert_eq!(html("a <!-- secret --> b {/* note */}c"), "<p>a  b c</p>");
    assert_eq!(html("<div>\n<!-- <Tabs> -->\nx\n</div>"), "<div>\n<p>x</p>\n</div>");
}

#[test]
fn indented_components_nest() {
    let out = render(
        "<Tabs>\n  <Tab label=\"A\">\n    - one\n    - two\n  </Tab>\n  <Tab label=\"B\">\n\n    ```sh\n    ls\n    ```\n\n  </Tab>\n</Tabs>\n",
    );
    assert!(out.errors.is_empty(), "{:?}", out.errors);
    let tabs = out.body.slots[0].children.as_ref().unwrap();
    assert_eq!(tabs.slots.len(), 2);
    assert!(tabs.slots[0].children.as_ref().unwrap().html.contains("<li>one</li>"));
    assert_eq!(tabs.slots[1].children.as_ref().unwrap().slots[0].props["code"], "ls\n");
}

#[test]
fn closing_tag_right_after_a_list() {
    let out = render("<Steps>\n1. a\n2. b\n</Steps>\nafter\n");
    assert!(out.errors.is_empty(), "{:?}", out.errors);
    let steps = out.body.slots[0].children.as_ref().unwrap();
    assert!(steps.html.trim_end().ends_with("</ol>"));
    assert!(out.body.html.contains("<p>after</p>"));
}

#[test]
fn multi_line_tags_and_inline_components() {
    let out = render(
        "<Card\n  title=\"a\"\n  items={['x', { y: 1 }]}\n>\nText\n</Card>\n\nA <Badge>new **one**</Badge> word\n",
    );
    assert!(out.errors.is_empty(), "{:?}", out.errors);
    assert_eq!(out.body.slots[0].props["items"][1]["y"], 1);
    let badge = out.body.slots[1].children.as_ref().unwrap();
    assert_eq!(badge.html, "new <strong>one</strong>");
}

#[test]
fn problems_have_lines_and_the_page_survives() {
    let out = render("one\n\n<Tabs>\n<Tab>\ntext\n\n</Tabs>\n\n</Foo>\n\n:::tip\n:var[lates]\n:::\n");
    assert_eq!(
        out.errors,
        [
            "4: `<Tab>` is not closed before the block around it ends on line 7",
            "9: there is no open <Foo> for this </Foo> to close",
            "12: unknown variable \"lates\". Did you mean \"latest\"?",
        ]
    );
    assert!(out.body.html.starts_with("<p>one</p>"));
    assert_eq!(out.body.slots.len(), 2);
}

#[test]
fn attributes_resolve_like_links() {
    let out = render(
        "<Card href=\"./01-next.md\" icon=\"/x\" />\n\n:::note{image=../a.png title=\"./b\"}\nx\n:::\n\n<a href=\"next.md#x\" id=\"here\">n</a>\n",
    );
    assert_eq!(out.body.slots[0].props["href"], "/docs/next/");
    assert_eq!(out.body.slots[1].props["image"], "/a.png");
    assert_eq!(out.body.slots[1].props["title"], "./b");
    assert!(out.body.html.contains("<a href=\"/docs/next/#x\" id=\"here\">"));
    assert!(out.found.anchors.contains("here"));
    assert_eq!(out.found.links.len(), 4);
}

#[test]
fn a_type_parameter_stays_text() {
    let out = render("A Vec<T> of *items* <a@b.dev>\n\nNext\n");
    assert_eq!(
        out.body.html.trim(),
        "<p>A Vec&lt;T&gt; of <em>items</em> <a href=\"mailto:a@b.dev\">a@b.dev</a></p>\n<p>Next</p>"
    );
    assert_eq!(out.errors.len(), 1);
}

#[test]
fn updates_are_headings() {
    let out = render(":::update[2.4.0]{date=2026-12-18}\nText\n:::\n\n:::update[2.4.0]{id=old}\nText\n:::\n");
    let slugs: Vec<_> = out.headings.iter().map(|h| h.slug.as_str()).collect();
    assert_eq!(slugs, ["2-4-0", "old"]);
    assert_eq!(out.body.slots[0].props["id"], "2-4-0");
    assert_eq!(out.headings[0].text, "2.4.0");
}

#[test]
fn images_take_attributes_and_captions() {
    let out = render("![A](./a.png \"The panel\"){width=400 frame}\n\nText ![B](b.png \"T\"){dark=./c.png} more {x}\n");
    let html = &out.body.html;
    assert!(
        html.contains("<figure class=\"pc-figure\"><img src=\"/docs/a.png\""),
        "{html}"
    );
    assert!(html.contains("class=\"pc-frame\" width=\"400\""), "{html}");
    assert!(html.contains("<figcaption>The panel</figcaption></figure>"), "{html}");
    assert!(html.contains("<p>Text <img src=\"/docs/b.png\""), "{html}");
    assert!(html.contains("<img src=\"/docs/c.png\" alt=\"B\""), "{html}");
    assert!(html.contains("> more {x}</p>"), "{html}");
    assert!(render("- ![A](a.png)").body.html.contains("<li><img"));
}

#[test]
fn absurd_nesting_is_cut_off() {
    for source in [
        "<A>\n".repeat(5000),
        format!("{}x{}", ":a[".repeat(5000), "]".repeat(5000)),
        format!("{}x", "<A>".repeat(1000)),
        format!("{}x{}", "<A>".repeat(3000), "</A>".repeat(3000)),
        "> ".repeat(5000),
        ":::a\n".repeat(5000),
    ] {
        render(&source);
    }
}

#[test]
fn markdown_inside_html_elements() {
    assert_eq!(
        html("<div class=\"a\">\n**b**\n</div>"),
        "<div class=\"a\">\n<p><strong>b</strong></p>\n</div>"
    );
    assert_eq!(
        html("<div>**b** [c](https://x.dev)</div>"),
        "<div><strong>b</strong> <a href=\"https://x.dev\">c</a></div>"
    );
    assert_eq!(
        html("Text\n<section>\n  <div>\n\n    - a\n    - b\n\n  </div>\n</section>\n\nAfter"),
        "<p>Text</p>\n<section>\n<div>\n<ul>\n<li>a</li>\n<li>b</li>\n</ul>\n</div>\n</section>\n<p>After</p>"
    );
    assert_eq!(
        html("<details>\n<summary>**More**</summary>\nText `x`\n</details>"),
        "<details>\n<summary><strong>More</strong></summary>\n\n<p>Text <code>x</code></p>\n</details>"
    );
    assert_eq!(
        html("<p align=\"center\">\n  *x*\n</p>"),
        "<p align=\"center\"><em>x</em></p>"
    );
}

#[test]
fn an_indented_first_line_does_not_flatten_the_rest() {
    let list = "- a\n  - b\n";
    let nested = html(&format!("<details>\n  <summary>x</summary>\n\n{list}\n</details>"));
    assert!(nested.contains(&html(list)), "{nested}");
}

#[test]
fn plain_html_stays_as_it_is() {
    for src in [
        "<ul>\n<li>\n<p>\n<div>\n*x*\n</div>\n</p>\n</li>\n</ul>",
        "<pre>\n<div>\n\n*x*\n</div>\n</pre>",
        "<style>\ndiv {}\n\n<div>\n*x*\n</style>",
        "<div class=\"a\">\n<a href=\"https://x.dev\"><b>x</b></a>\n<a href=\"https://y.dev\">y</a>\n</div>",
    ] {
        let squeeze = |text: &str| text.split_whitespace().collect::<String>();
        assert_eq!(squeeze(&html(src)), squeeze(src));
    }
    assert_eq!(render("    <div>\n    x\n    </div>").body.slots[0].kind, Kind::Code);
    let after = render("<div>\n<p>a\nb</p></div>\n\n    code");
    assert_eq!(after.body.slots[0].kind, Kind::Code);
}

#[test]
fn elements_as_attributes() {
    let out = render("<Card icon={<Lamp on />} title={<>Don't **stop**</>} list={[{ a: <b>x</b> }]} />\n");
    assert!(out.errors.is_empty(), "{:?}", out.errors);
    let card = &out.body.slots[0];
    assert!(card.rich);
    assert_eq!(card.props["icon"]["$fragment"]["slots"][0]["name"], "Lamp");
    assert_eq!(card.props["title"]["$fragment"]["html"], "Don't <strong>stop</strong>");
    assert_eq!(card.props["list"][0]["a"]["$fragment"]["html"], "<b>x</b>");
    assert!(!render("<Card title=\"a\" />").body.slots[0].rich);
}

#[test]
fn html_written_the_react_way() {
    let src =
        "<div className=\"a\" style={{ color: 'red' }}>\n\nSee <span style={{ marginTop: 4 }}>*this*</span>.\n\n</div>";
    assert_eq!(
        html(src),
        "<div class=\"a\" style=\"color: red\">\n<p>See <span style=\"margin-top: 4px\"><em>this</em></span>.</p>\n</div>"
    );
    let out = render("A <button onClick={() => go()}>b</button>");
    assert_eq!(out.body.html.trim(), "<p>A <button>b</button></p>");
    assert!(out.errors[0].starts_with("1: {() => go()} cannot be used as an attribute"));
}

#[test]
fn html_tables_scroll_in_a_box() {
    let table = "<table><tr><td><table></table></td></tr></table>";
    let boxed = format!("<div class=\"pc-table\">{table}</div>");
    assert_eq!(html(&format!("{table}\n")).trim(), boxed);
    assert_eq!(html("<table><tr>\n").trim(), "<table><tr>\n</table>");
}

#[test]
fn finds_components_at_any_depth() {
    let is_typed = |component: &Component| component.props.contains_key(crate::code::HIDDEN);
    let typed = "::::note\n:::card\n```ts types\nlet a;\n```\n:::\n::::\n";
    assert!(render(typed).body.has(&is_typed));
    assert!(!render(&typed.replace(" types", "")).body.has(&is_typed));
}
