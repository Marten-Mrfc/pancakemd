use std::sync::Arc;

use super::names::{Found, Names};
use super::*;

fn vault(is_vault: bool) -> Content {
    let files = [
        "index.md",
        "Notes/Big idea.md",
        "Notes/deep/Big idea.md",
        "Notes/My-Page.md",
        "img/a b.png",
    ];
    Content {
        names: Arc::new(Names::new(files.map(String::from))).into(),
        vault: is_vault.into(),
        ..Content::default()
    }
}

fn note(text: &str) -> String {
    normalize(text.to_string(), "Notes/today.md", &vault(true), Role::Page)
}

fn page(text: &str) -> String {
    normalize(text.to_string(), "Notes/today.md", &vault(false), Role::Page)
}

#[test]
fn code_and_text_from_other_files() {
    assert_eq!(
        page("<<< @/code/a.ts#part{1,3 ts:line-numbers} [A]\n"),
        "```ts file=\"/code/a.ts#part\" [A] {1,3} showLineNumbers\n```\n"
    );
    assert_eq!(page("  <<< ../a.ansi\n"), "  ```ansi file=\"../a.ansi\"\n  ```\n");
    assert_eq!(page("<!--@include: ./a.md-->\n"), "::include{file=\"./a.md\"}\n");
    assert_eq!(page("`<<< a.ts` and <<< b\n"), "`<<< a.ts` and <<< b\n");
    assert_eq!(
        page("```\n<<< @/a.ts\n;--8<-- \"x\"\n```\n"),
        "```\n<<< @/a.ts\n--8<-- \"x\"\n```\n"
    );
}

#[test]
fn a_line_of_colons_closes_what_is_inside() {
    let text = "::: warning\nA\n::: code-group\n```\n:::\n```\n:::\nB\n";
    assert_eq!(colons::closed(text), text.replace("\n:::\nB", "\n:::\n:::\nB"));
    for fine in [
        "::: a\n::: b\n:::\n:::\n",
        ":::: a\n::: b\n:::\n::::\n",
        "::: a\n",
        "```\n::: a\n```\n",
    ] {
        assert_eq!(colons::closed(fine), fine);
    }
}

#[test]
fn tabs_of_a_vitepress_plugin() {
    assert_eq!(
        page("::: tabs key:a\n== One\nText\n\n::: tip\nHi\n:::\n== Two\nMore\n:::\nEnd\n"),
        ":::::tabs\n::::tab[One]\nText\n\n::: tip\nHi\n:::\n::::\n:::tab[Two]\nMore\n:::\n:::::\nEnd\n"
    );
}

/// A page of a folder that was made for another tool.
fn loose(text: &str) -> String {
    let mut content = vault(false);
    content.project = Some(crate::project::Project {
        is_loose: true,
        ..Default::default()
    });
    normalize(text.to_string(), "Notes/today.md", &content, Role::Page)
}

#[test]
fn attributes_of_mkdocs_and_jekyll() {
    let cases = [
        ("\\prod_{i=1}^n", "\\prod_{i=1}^n"),
        ("[A](b.md){: target=\"_blank\" .x } b", "[A](b.md) b"),
        (
            "[Go](b.md){ .md-button .md-button--primary }",
            ":button[Go]{href=\"b.md\"}",
        ),
        ("[Go](b.md){ .md-button }", ":button[Go]{href=\"b.md\" quiet}"),
        ("[](){#own} A", "<a id=\"own\"></a> A"),
        (
            "**A**{.b} `c`{ .d } {:ok, x} f({ a: 1 })",
            "**A** `c` {:ok, x} f({ a: 1 })",
        ),
        ("![A](b.png){ width=300 }", "![A](b.png){ width=300 }"),
        ("A\n{: .lead }\n", "A\n\n"),
        (
            "> #### Mind {: .warning}\n>\n> This.\n\nB",
            ":::warning[Mind]\n\nThis.\n:::\nB",
        ),
        ("{: .note }\nMind\nthis.\n\nB", ":::note\nMind\nthis.\n:::\n\nB"),
        (
            "{: .warning-title }\n> Hot\n>\n> Off.\n",
            ":::warning[Hot]\n\nOff.\n:::\n",
        ),
        ("* TOC\n{:toc}\nA {:toc}", "\n\nA {:toc}"),
        (
            "Press ++ctrl+c++, not C++ and C++ or i++",
            "Press :kbd[Ctrl+C], not C++ and C++ or i++",
        ),
        (
            "[:octicons-arrow-right-24: Go](a.md) :material-check:{ .ok }",
            "[:icon[arrow-right] Go](a.md) :icon[check]",
        ),
        ("{: .x }\n:fontawesome-brands-js: JS", "\nJS"),
        (
            "*[HTML]: Hyper\n<div class=\"a\" markdown>\n**B**\n</div>\n",
            "\n<div class=\"a\">\n\n**B**\n</div>\n",
        ),
        (
            "<script setup lang=\"ts\">\nimport A from 'a'\n</script>\n\n# B\n",
            "\n\n\n\n# B\n",
        ),
        ("```\n[A](b){ .c }\n```\n", "```\n[A](b){ .c }\n```\n"),
    ];
    for (written, wanted) in cases {
        assert_eq!(loose(written), wanted);
        assert!(!page(written).contains(":::"), "{written}");
    }
}

#[test]
fn tags_of_hugo_and_jekyll() {
    let cases = [
        (
            "[A]({{< ref \"a.md#b\" >}}) [B]({% link b.md %}#c)",
            "[A](a.md#b) [B](/b.md#c)",
        ),
        (
            "[A]({{ site.baseurl }}/a) [B]({{ '/b' | relative_url }})",
            "[A](/a) [B](/b)",
        ),
        (
            "{{ version }} {{< new-in 1 >}} {{< term text=\"Pod\" id=\"p\" >}}",
            "{{ version }} {{< new-in 1 >}} Pod",
        ),
        (
            "{% highlight ruby linenos %}\na\n{% endhighlight %}\nB",
            "````ruby showLineNumbers\na\n````\nB",
        ),
        ("{{< highlight go >}}\na\n{{< /highlight >}}\n", "````go\na\n````\n\n"),
        ("{{< figure src=\"a.png\" title=\"T\" >}}\nB", "![T](<a.png> \"T\")\nB"),
        (
            "{{% notice tip \"Hey\" %}}\nA\n{{% /notice %}}\n",
            ":::tip[Hey]\nA\n:::\n\n",
        ),
        (
            "{{< callout type=\"error\" >}}\nA\n{{< /callout >}}\n",
            ":::danger[Error]\nA\n:::\n\n",
        ),
        ("{{< note >}}A **b**{{< /note >}}\n", ":::note\nA **b**\n:::\n\n"),
        (
            "{{% details title=\"T\" closed=\"true\" %}}\nA\n{{% /details %}}\n",
            ":::details[T]\nA\n:::\n\n",
        ),
        (
            "{{< tabs items=\"A,B\" >}}\n{{< tab >}}a{{< /tab >}}\n{{< tab name=\"C\" >}}c{{< /tab >}}\n{{< /tabs >}}\n",
            "::::tabs\n:::tab[A]\na\n:::\n:::tab[C]\nc\n:::\n::::\n\n",
        ),
        ("# A\n## {{% heading \"whatsnext\" %}}\n", "# A\n## What's next\n"),
        ("`{{</* a */>}}` {{ x }}", "`{{< a >}}` {{ x }}"),
        (
            "<B>A</B><BR/> List<B> <T>{{ x }}\n<P>A",
            "<b>A</b><br/> List<b> <T>{{ x }}\n<P>A",
        ),
        ("{{< cards >}}\nA\n{{< /cards >}}\n", "\nA\n\n"),
        ("```\n{{< note >}}\n```\n", "```\n{{< note >}}\n```\n"),
    ];
    for (written, wanted) in cases {
        assert_eq!(loose(written), wanted);
    }
}

#[test]
fn grids_of_cards() {
    let grid = "<div class=\"grid cards\" markdown>\n\n-   :material-clock-fast:{ .lg } __Set up__\n\n    ---\n\n    In a minute\n\n    [:octicons-arrow-right-24: Go](a.md)\n\n-   :material-bug: &nbsp;\n    **B**\n\n    ---\n\n    See [c](c.md)\n\n    ---\n\n    and [d](d.md)\n\n</div>\nEnd\n";
    assert_eq!(
        loose(grid),
        "::::cards\n:::card[Set up]{href=\"a.md\" icon=clock}\nIn a minute\n:::\n:::card[B]{icon=bug}\nSee [c](c.md)\n\n\nand [d](d.md)\n:::\n::::\n\nEnd\n"
    );
    let plain = "<div class=\"grid cards\" markdown>\n\n- A\n\n</div>\n";
    assert_eq!(loose(plain), "<div class=\"grid cards\">\n\n\n- A\n\n</div>\n");
}

#[test]
fn links_by_name() {
    assert_eq!(note("See [[Big idea]]."), "See [Big idea](./Big%20idea.md).");
    assert_eq!(note("[[big idea#Why so|why]]"), "[why](./Big%20idea.md#why-so)");
    assert_eq!(note("[[deep/Big idea]]"), "[Big idea](./deep/Big%20idea.md)");
    assert_eq!(note("[[#A plan]]"), "[A plan](#a-plan)");
    assert_eq!(note("| [[Big idea\\|x]] |"), "| [x](./Big%20idea.md) |");
    assert_eq!(note("[[Nowhere]]"), "[Nowhere](../Nowhere.md)");
    assert_eq!(
        page("The page [[about it|My Page]]"),
        "The page [about it](./My-Page.md)"
    );
}

#[test]
fn leaves_other_brackets_alone() {
    for text in [
        "[[Nowhere]]",
        "[[1]](https://a.b)",
        "`[[Big idea]]`",
        "    [[Big idea]]",
        "\\[[Big idea]]",
        "50%% and 60%%",
    ] {
        assert_eq!(page(text), text);
    }
    let code = "```\n[[Big idea]]\n> [!x] y\n:rocket:\n```\n";
    assert_eq!(page(code), code);
}

#[test]
fn embeds() {
    assert_eq!(note("![[a b.png|300]]"), "![](../img/a%20b.png){width=300}");
    assert_eq!(
        note("![[a b.png|A lamp|300x200]]"),
        "![A lamp](../img/a%20b.png){width=300}"
    );
    assert_eq!(note("![[Big idea]]"), "::include{file=\"./Big idea.md\"}");
    assert_eq!(
        note("![[Big idea#Why]]"),
        "::include{file=\"./Big idea.md\" section=\"Why\"}"
    );
    assert_eq!(note("As in ![[Big idea]]"), "As in [Big idea](./Big%20idea.md)");
}

#[test]
fn callouts() {
    assert_eq!(
        note("> [!faq]- Why?\n> Because.\n\nNext"),
        ":::info[Why?]{collapsible}\nBecause.\n:::\nNext"
    );
    assert_eq!(note("> [!todo]\n> One"), ":::info[To do]\nOne\n:::\n");
    assert_eq!(note("> [!my-kind]\n> One"), ":::note[My kind]\nOne\n:::\n");
    assert_eq!(note("> [!NOTE]\n> One"), "> [!NOTE]\n> One");
    assert_eq!(note("> [!quote] Ada\n> One"), "> **Ada**  \n> One");
    let nested = "> [!tip] A\n> > [!bug] B\n> > b\n>\n> a\n";
    assert_eq!(note(nested), "::::tip[A]\n:::bug[B]\nb\n:::\na\n::::\n");
    assert_eq!(note("- x\n\n  > [!tip] A\n  > b\n"), "- x\n\n  :::tip[A]\n  b\n  :::\n");
}

#[test]
fn comments_and_ids_only_in_a_vault() {
    assert_eq!(note("a %%b%% c\n%%\nhidden\n%%\nd"), "a  c\n\n\n\nd");
    assert_eq!(note("- Text ^my-id\n"), "- <span id=\"^my-id\"></span>Text ");
    assert_eq!(page("a %%b%% ^c"), "a %%b%% ^c");
}

#[test]
fn emoji() {
    assert_eq!(page("Go :rocket: :+1:!"), "Go 🚀 👍!");
    for text in ["10:30:15", "a:rocket:", "::rocket::", ":nothing-here:", "|:---:|"] {
        assert_eq!(page(text), text);
    }
}

#[test]
fn a_first_heading_is_the_title() {
    assert_eq!(page("<!-- x -->\n\n## A\n\n### B\n"), "<!-- x -->\n\n# A\n\n## B\n");
    for text in [
        "## A\n\n## B\n",
        "Text\n\n## A\n",
        "---\ntitle: X\n---\n## A\n",
        "# A\n\n## B\n",
    ] {
        assert_eq!(page(text), text);
    }
}

#[test]
fn mdbook() {
    let fence = "```rust\n{{#rustdoc_include ../code/main.rs:here}}\n```\n";
    assert_eq!(page(fence), "```rust file=\"../code/main.rs#here\"\n\n```\n");
    assert_eq!(
        page("```\n{{#include out.txt:3:}}\n```\n"),
        "```txt file=\"./out.txt#3-end\"\n\n```\n"
    );
    assert_eq!(page("{{#include part.md}}\n"), "::include{file=\"./part.md\"}\n");
    assert_eq!(page("{{#if a}}\n"), "{{#if a}}\n");
}

#[test]
fn sections() {
    let body = "intro\n\n## One\na\n### In\nb\n## Two\nc\n";
    assert_eq!(&body[section(body, "One").unwrap()], "## One\na\n### In\nb\n");
    assert_eq!(&body[section(body, "two").unwrap()], "## Two\nc\n");
    assert_eq!(section(body, "Three"), None);
}

#[test]
fn a_name_in_the_same_folder_comes_first() {
    let names = Names::new(["a/x.md", "b/x.md"].map(String::from));
    assert_eq!(names.find("x", "b/page.md"), Some(Found::File("b/x.md".into())));
}

#[test]
fn headings_with_a_line_below() {
    assert_eq!(
        page("ripgrep (rg)\n------------\nText\n\n### More\n"),
        "ripgrep (rg)\n============\nText\n\n## More\n"
    );
    for text in ["One\n---\n\nTwo\n---\n", "Text\n\n---\n\n## A\n", "One\n===\n\n## A\n"] {
        assert_eq!(page(text), text);
    }
}

#[test]
fn headings_with_emoji_keep_their_address() {
    assert_eq!(
        page("# A\n\n## Sponsors :heart:\n"),
        "# A\n\n## Sponsors ❤️ {#sponsors-heart}\n"
    );
}

#[test]
fn the_block_of_an_id() {
    let body = "a\n\n:::tip\nb\n\nc\n:::\n<span id=\"^x\"></span>\n\nd <span id=\"^y\"></span>e\n";
    assert_eq!(
        &body[section(body, "^x").unwrap()],
        ":::tip\nb\n\nc\n:::\n<span id=\"^x\"></span>\n"
    );
    assert_eq!(&body[section(body, "^y").unwrap()], "d <span id=\"^y\"></span>e\n");
}

#[test]
fn blocks_of_mkdocs() {
    assert_eq!(
        page("!!! note \"A [title\"\n\n    Text\n\n        code\n    - item\n\nAfter\n"),
        ":::note[A \\[title]\n\nText\n\n    code\n- item\n:::\nAfter\n"
    );
    assert_eq!(
        page("??? question\n    Text\n"),
        ":::info[Question]{collapsible}\nText\n:::\n"
    );
    assert_eq!(page("???+ tip \"\"\n    Text\n"), ":::tip{open}\nText\n:::\n");
    assert_eq!(
        page("=== \"One\"\n\n    A\n\n    !!! tip\n        B\n\n=== \"Two\"\n\n    C\n\nAfter\n"),
        ":::::tabs\n::::tab[One]\n\nA\n\n:::tip\nB\n:::\n::::\n:::tab[Two]\n\nC\n:::\n:::::\nAfter\n"
    );
    assert_eq!(page("/// tip | Quick\nText\n///\n"), ":::tip[Quick]\nText\n:::\n");
    assert_eq!(
        page("- a\n\n    !!! tip\n        B\n"),
        "- a\n\n    :::tip\n    B\n    :::\n"
    );
    for text in ["!!! wow this is loud\n", "Title\n=====\n", "What???\n", "/// \n"] {
        assert_eq!(page(text), text);
    }
}

#[test]
fn blocks_of_gitbook_docsify_and_quarto() {
    assert_eq!(
        page("{% hint style=\"warning\" %}\nText\n{% endhint %}\n"),
        ":::warning\nText\n:::\n"
    );
    assert_eq!(
        page(
            "{% tabs %}\n{% tab title=\"A\" %}\nOne\n{% endtab %}\n\n{% tab title=\"B\" %}\nTwo\n{% endtab %}\n{% endtabs %}\n"
        ),
        "::::tabs\n:::tab[A]\nOne\n:::\n:::tab[B]\nTwo\n:::\n::::\n"
    );
    assert_eq!(
        page("!> Be **careful**\nplease\n\nText\n"),
        ":::warning\nBe **careful**\nplease\n:::\nText\n"
    );
    assert_eq!(page("# A\n## Hello, you :id=hi\n"), "# A\n## Hello, you {#hi}\n");
    assert_eq!(
        page("::: {.callout-tip collapse=\"true\"}\n## A title\nText\n:::\n"),
        ":::tip[A title]{collapsible}\nText\n:::\n"
    );
    assert_eq!(page("[[toc]]\n\nText\n"), "\n\nText\n");
    assert_eq!(
        page("{% stepper %}\n{% step %}\n### One\n\nA\n{% endstep %}\n{% endstepper %}\n"),
        ":::steps\n\n### One\n\nA\n\n:::\n"
    );
    assert_eq!(
        page("{% code title=\"a.js\" lineNumbers=\"true\" %}\n```js\na()\n```\n{% endcode %}\n"),
        "```js title=\"a.js\" showLineNumbers\na()\n```\n"
    );
    assert_eq!(
        page("{% embed url=\"https://youtu.be/a\" %}\n"),
        "<VideoPlayer src=\"https://youtu.be/a\" alt=\"Video\" />\n"
    );
    assert_eq!(page("{% raw %}\n"), "{% raw %}\n");
}

#[test]
fn blocks_of_gitbook_on_one_line_and_in_html() {
    assert_eq!(
        loose(
            "{% tabs %}\n\n{% tab title=\"A\" icon=\"x\" %} One {% endtab %}\n\n{% tab title=\"B\" %}\nTwo {% endtab %}\n\n{% endtabs %}\n"
        ),
        "::::tabs\n:::tab[A]\nOne\n:::\n:::tab[B]\nTwo\n:::\n::::\n"
    );
    assert_eq!(
        loose(
            "{% columns %}\n{% column width=\"50%\" %}\nA\n{% endcolumn %}\n\n{% column %}\nB\n{% endcolumn %}\n{% endcolumns %}\n"
        ),
        "::::columns\n:::column\nA\n:::\n:::column\nB\n:::\n::::\n\n"
    );
    assert_eq!(
        loose("{% include \"../.gitbook/includes/a.md\" %}\n"),
        "::include{file=\"../.gitbook/includes/a.md\"}\n"
    );
    assert_eq!(
        loose("{% file src=\"a/b (1).pdf\" %}\nThe manual\n{% endfile %}\n{% file src=\"c.zip\" %}\n"),
        "[The manual](<a/b (1).pdf>)\n\n[c.zip](<c.zip>)\n"
    );
    assert_eq!(
        loose(
            "See <a href=\"https://a.b\" class=\"button secondary\" data-icon=\"x\">**More**</a> or <a href=\"c\">c</a>.\n"
        ),
        "See :button[**More**]{href=\"https://a.b\" quiet} or <a href=\"c\">c</a>.\n"
    );
    let table = concat!(
        "<table data-view=\"cards\"><thead><tr><th></th><th></th><th data-hidden data-card-cover data-type=\"files\"></th>",
        "<th data-hidden data-card-target data-type=\"content-ref\"></th></tr></thead><tbody>",
        "<tr><td><strong>Lamps</strong></td><td>All <em>lamps</em></td><td><a href=\"a.png\">a.png</a></td><td><a href=\"page1/\">page1</a></td></tr>",
        "<tr><td>Out</td><td></td><td></td><td></td></tr></tbody></table>\n"
    );
    assert_eq!(
        loose(table),
        "\n::::cards\n:::card[Lamps]{href=\"page1/\" image=\"a.png\"}\nAll *lamps*\n:::\n:::card[Out]\n:::\n::::\n"
    );
    let own = ":::card[A [b]]{href=\"c\"}\n:button[D]{href=\"e\"} {{< x >}} [f](g)\n:::\n";
    assert_eq!(loose(&own.replace("(g)", "(g){.h}")), own);
    let code = "```md\n{% tab title=\"A\" %} One {% endtab %}\n```\n";
    assert_eq!(loose(code), code);
}

#[test]
fn shortcodes_that_hugo_has_itself() {
    assert_eq!(
        loose("{{< highlight go \"linenos=inline, hl_Lines=1 3-4, linenostart=9\" >}}\na()\n{{< /highlight >}}\n"),
        "````go {1,3-4} showLineNumbers startLine=9\na()\n````\n\n"
    );
    assert_eq!(
        loose("{{< figure src=\"/a.svg\" alt=\"A\" width=\"300px\" >}}\n"),
        "![A](</a.svg>){width=300}\n"
    );
    assert_eq!(loose("{{< gist me 12ab >}}\n"), "<https://gist.github.com/me/12ab>\n");
    assert_eq!(loose("A {{/* not for readers */}}B\n"), "A B\n");
    assert_eq!(loose("{{% comment %}} TODO {{% /comment %}}\nText\n"), "Text\n");
}

#[test]
fn pictures_for_two_themes() {
    let logo = concat!(
        "<p align=\"center\"><picture>\n",
        "  <source media=\"(prefers-color-scheme: dark)\" srcset=\"img/dark.svg\">\n",
        "  <img alt=\"Logo\" src=\"img/light.svg\" width=\"200\">\n",
        "</picture></p>\n"
    );
    assert_eq!(
        page(logo),
        concat!(
            "<p align=\"center\"><img class=\"pc-only-light\" alt=\"Logo\" src=\"img/light.svg\" width=\"200\">",
            "<img class=\"pc-only-dark\" alt=\"Logo\" src=\"img/dark.svg\" width=\"200\"></p>\n"
        )
    );
    let small = "<picture><source srcset=\"a.webp 2x\"><img src='a.png'></picture>\n";
    assert_eq!(page(small), "<img src='a.png'>\n");
    let away = "<picture><source srcset=\"https://a.b/a.webp\"><img src='a.png'></picture>\n";
    assert_eq!(page(away), away);
}

#[test]
fn headings_that_are_no_title() {
    let is_part = |body: &str, is_readme: bool| has_many_titles("", body, is_readme);
    assert!(is_part("# v1.2.0\n\n- a\n\n# v1.1.0\n", false));
    assert!(is_part("14.1.1 (2024-09-08)\n===\nText\n\n14.1.0\n===\n", false));
    assert!(is_part("[![a](b)](c)\n\nA tool.\n\n# INSTALL\n\n# USE\n", false));
    assert!(is_part("A tool.\n\n# Install\n", true));
    assert!(!is_part("A tool.\n\n# Install\n", false));
    assert!(!is_part("[![a](b)](c)\n\n# Tool\n\n# Use\n", true));
    assert!(!is_part("# Tool\n\n```sh\n# 1.0\n```\n", true));
    assert!(!is_part("Tool\n====\nText\n\nUse\n===\n", true));
}

#[test]
fn blocks_and_words_of_myst() {
    let cases = [
        (
            "```{note}\n:class: dropdown\nA {kbd}`Esc`\n```\n",
            ":::note{collapsible}\n\nA <kbd>Esc</kbd>\n:::\n",
        ),
        (":::{admonition} Mind\n:class: tip\nA\n:::\n", ":::tip[Mind]\nA\n:::\n"),
        (
            "```{code-block} python\n:caption: a.py\n:emphasize-lines: 1, 3\na\n```\n",
            "```python title=\"a.py\" {1,3}\na\n```\n",
        ),
        (
            "```{image} a.png\n:alt: A\n:width: 200px\n```\n",
            "![A](<./a.png>){width=200}\n",
        ),
        ("(here)=\n## A\n", "<span id=\"here\"></span>\n\n## A\n"),
        (
            "```{math}\nx\n```\n{math}`y` {sub}`2`\n",
            "$$\n\nx\n$$\n$y$ <sub>2</sub>\n",
        ),
        (
            "{ref}`words <nowhere>` {py:class}`~a.b.C` `{ref}`\n",
            "words `C` `{ref}`\n",
        ),
        ("```{toctree}\n:hidden:\na\n```\nB\n% no\n", "B\n\n"),
        (
            "```{list-table}\n:header-rows: 1\n\n* - A\n  - B\n* - c\n  - d\n```\n",
            "| A | B |\n|---|---|\n| c | d |\n",
        ),
        (
            "::::{tab-set}\n:::{tab-item} One\na\n:::\n::::\n",
            "::::tabs\n:::tab[One]\na\n:::\n::::\n",
        ),
        ("```{unknown}\na\n```\n", "```txt\na\n```\n"),
    ];
    for (written, wanted) in cases {
        let found = myst::plain(written, "Notes/today.md", &vault(false));
        let lines = |text: &str| {
            text.lines()
                .filter(|line| !line.is_empty())
                .collect::<Vec<_>>()
                .join("\n")
        };
        assert_eq!(lines(&found), lines(wanted));
        assert!(myst::is_used(written), "{written}");
    }
    for other in [
        "```{r}\na\n```",
        "::: {.note}\nA\n:::",
        "a `{b}` c",
        "```js {1}\n```",
        "{% a %}`b`",
    ] {
        assert!(!myst::is_used(other), "{other}");
    }
}

#[test]
fn cells_and_blocks_of_quarto() {
    let cases = [
        ("```{r}\n#| echo: false\na\n```\n", "```r\na\n```\n"),
        ("```{r setup, include=FALSE}\na\n```\nB\n", "\nB\n"),
        (
            "```{r}\n#| fig-cap: \"C\"\nknitr::include_graphics(\"a.png\")\n```\n",
            "![C](<a.png> \"C\")\n",
        ),
        (
            "``` {.yaml filename=\"a.yml\"}\na\n```\n",
            "```yaml title=\"a.yml\"\na\n```\n",
        ),
        ("```{{python}}\na\n```\n", "```python\na\n```\n"),
        (
            "::: {.panel-tabset}\n## A\na\n## B\nb\n:::\n",
            "::::tabs\n:::tab[A]\na\n:::\n:::tab[B]\nb\n:::\n::::\n\n",
        ),
        ("::: {.content-visible when-format=\"pdf\"}\nA\n:::\nB\n", "\nB\n"),
        ("::: {.column}\nA\n:::\n", "\nA\n"),
        (
            "# (PART) One {-}\n## Two {#sec-two .unnumbered}\n",
            "# One\n## Two {#sec-two}\n",
        ),
        (
            "[a]{.mark} m^2^ $x^2$ and y^2$\n",
            "==a== m<sup>2</sup> $x^2$ and y^2$\n",
        ),
        (
            "![A](a.png){#fig-a fig-alt=\"B\" width=50%}\n",
            "<span id=\"fig-a\"></span>\n\n![B](a.png \"A\")\n",
        ),
        ("See @fig-none, @knuth and a@b.c\n", "See Figure, @knuth and a@b.c\n"),
        (
            "\\begin{align}\nx (\\#eq:a)\n\\end{align}\n",
            "$$\n\\begin{align}\nx \n\\end{align}\n$$\n",
        ),
    ];
    assert_eq!(
        quarto::plain("H~2~O ~~a~~^[See *b*.]\n", "Notes/today.qmd", &vault(false)),
        "H<sub>2</sub>O ~~a~~[^inline-1]\n\n[^inline-1]: See *b*.\n"
    );
    for (written, wanted) in cases {
        assert_eq!(quarto::plain(written, "Notes/today.qmd", &vault(false)), wanted);
    }
}

#[test]
fn blocks_of_docfx() {
    let cases = [
        (
            "  :::image type=\"content\" source=\"~/a.png\" alt-text=\"A\":::\n",
            "  ![A](</a.png>)\n",
        ),
        (
            "[!INCLUDE [x](~/includes/a.md)]\n",
            "::include{file=\"/includes/a.md\"}\n",
        ),
        (
            ":::moniker range=\">= a-2\"\nA\n:::moniker-end\n:::moniker range=\"< a-2\"\nB\n:::moniker-end\nC\n",
            "\nA\n\n\nC\n",
        ),
        (":::moniker range=\"= a-1\"\nB\n:::moniker-end\n", "\nB\n\n"),
        (
            "# [One](#tab/one)\na\n# [Two](#tab/two)\nb\n\n---\nC\n",
            "::::tabs\n:::tab[One]\na\n:::\n:::tab[Two]\nb\n:::\n::::\n\nC\n",
        ),
        (
            "<xref:System.IO.Stream.Read*?displayProperty=nameWithType> `<xref:a>`\n",
            "[`Stream.Read`](https://learn.microsoft.com/dotnet/api/system.io.stream.read) `<xref:a>`\n",
        ),
        ("> [!div class=\"checklist\"]\n> * A\n", ">\n> * A\n"),
        ("[!code-csharp[](a/B.cs?name=x)]\n", "`B.cs`\n"),
        (
            "```\n:::image source=\"a\":::\n```\n",
            "```\n:::image source=\"a\":::\n```\n",
        ),
    ];
    for (written, wanted) in cases {
        assert_eq!(docfx::plain(written, "Notes/today.md", &vault(false)), wanted);
    }
}

#[test]
fn blocks_of_logseq() {
    let written = "title:: Lamps\ntype:: [[Thing]]\n\n- Intro\n  id:: 63\n\t- one\n\t  collapsed:: true\n\t\t- two\n- ## Use\n\t- TODO buy\n\t- ### Deep\n\t\t- `a`\n\t\t- {{query (task TODO)}}\n\t\t- [text]([[Page]]) ((634fb104-f332-4743-904a-4827ee754bfc))\n- ```js\n  - no list\n  a:: b\n  ```\n-\n";
    let wanted = "# Lamps\n\nIntro\n\n- one\n  - two\n\n## Use\n\n- [ ] buy\n\n### Deep\n\n- `a`\n- [[Page|text]]\n\n```js\n- no list\na:: b\n```\n\n";
    assert_eq!(logseq::plain(written, "pages/x.md"), wanted);
    assert!(logseq::plain("- # A\n- ## B\n", "pages/a___b.md").starts_with("# a/b\n\n## A\n\n### B\n"));
}

#[test]
fn names_of_code_in_brackets() {
    let cases = [
        ("Set [`~A.b.run`] or [`C`].\n", "Set `run` or `C`.\n"),
        (
            "[`a`](b) [`c`][d] [`e`] `[`f`]`\n\n[`e`]: x\n",
            "[`a`](b) [`c`][d] [`e`] `[`f`]`\n\n[`e`]: x\n",
        ),
        ("[a `[]`](`t:A.b/0`), [c](d.md)\n", "a `[]`, [c](d.md)\n"),
        ("## A\n\n[[autodoc]] A\n    - all\n\nB\n", "## A\n\n\nB\n"),
        (
            "\nr[items.fn]\nA function.\n",
            "\n<span id=\"r-items.fn\"></span>A function.\n",
        ),
        (
            "\nr[a]\n```x\nr[b]\n```\n",
            "\n<span id=\"r-a\"></span>\n\n```x\nr[b]\n```\n",
        ),
    ];
    for (written, wanted) in cases {
        assert_eq!(code_names::plain(written), wanted);
    }
}
