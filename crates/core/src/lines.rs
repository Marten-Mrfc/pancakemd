/// Maps byte offsets in converted text back to line numbers in the source file.
#[derive(Debug, Default, Clone)]
pub struct Lines {
    starts: Vec<(usize, u32)>,
}

impl Lines {
    pub fn plain(text: &str, first: u32) -> Self {
        let mut lines = Lines::default();
        let mut offset = 0;
        for (line, content) in (first..).zip(text.split_inclusive('\n')) {
            lines.push(offset, line);
            offset += content.len();
        }
        if lines.starts.is_empty() {
            lines.push(0, first);
        }
        lines
    }

    pub fn push(&mut self, offset: usize, line: u32) {
        self.starts.push((offset, line));
    }

    pub fn at(&self, offset: usize) -> u32 {
        let index = self.starts.partition_point(|(start, _)| *start <= offset);
        self.starts.get(index.saturating_sub(1)).map_or(1, |(_, line)| *line)
    }
}
