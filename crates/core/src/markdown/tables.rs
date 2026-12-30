use pulldown_cmark::{Alignment, CowStr, Event, Tag, TagEnd};

/// A table without a title above its first column names its rows there, so those cells become headers of their row.
/// Screen readers then say the name with every number. The cells are HTML, so the other columns move up one place.
pub(super) fn name_rows(events: &mut [Event]) {
    let start = events
        .iter()
        .rposition(|event| matches!(event, Event::Start(Tag::Table(_))));
    let Some(table) = start.map(|start| &mut events[start..]) else {
        return;
    };
    let [
        Event::Start(Tag::Table(columns)),
        Event::Start(Tag::TableHead),
        Event::Start(Tag::TableCell),
        Event::End(TagEnd::TableCell),
        ..,
    ] = table
    else {
        return;
    };
    if columns.len() < 2 {
        return;
    }
    let style = match columns.remove(0) {
        Alignment::None => "",
        Alignment::Left => " style=\"text-align: left\"",
        Alignment::Center => " style=\"text-align: center\"",
        Alignment::Right => " style=\"text-align: right\"",
    };
    let mut close = None;
    for i in 2..table.len() {
        let is_first = matches!(table[i - 1], Event::Start(Tag::TableHead | Tag::TableRow));
        if is_first && matches!(table[i], Event::Start(Tag::TableCell)) {
            let is_empty = matches!(table.get(i + 1), Some(Event::End(TagEnd::TableCell)));
            let open = if is_empty { "<td" } else { "<th scope=\"row\"" };
            close = Some(if is_empty { "</td>" } else { "</th>" });
            table[i] = Event::Html(CowStr::from(format!("{open}{style}>")));
        } else if matches!(table[i], Event::End(TagEnd::TableCell))
            && let Some(tag) = close.take()
        {
            table[i] = Event::Html(CowStr::Borrowed(tag));
        }
    }
}
