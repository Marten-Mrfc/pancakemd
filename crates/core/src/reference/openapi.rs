//! One page per operation, grouped by tag, with an overview and a page for shared objects.

mod console;

use std::cell::LazyCell;
use std::collections::{BTreeSet, HashMap, HashSet};
use std::fmt::Write;

use rayon::prelude::*;
use serde_json::{Map, Value, json};

use super::document::Document;
use super::sample::{self, Body, Request};
use super::schema::{Direction, Field, Schemas};
use super::text::{Names, code, description, first_paragraph, kebab, label, plain_line, sentence, title_of};
use super::{ApiOptions, Language, Words};
use crate::slug::slugify;
use crate::{links, route};

const METHODS: [&str; 8] = ["get", "post", "put", "patch", "delete", "head", "options", "trace"];
const HIDDEN: [&str; 3] = ["x-internal", "x-hidden", "x-excluded"];
/// Names that say nothing: `content/openapi.yaml` becomes `/api/`, and `content/shop/openapi.yaml` becomes `/shop/`.
const GENERIC: [&str; 5] = ["openapi", "swagger", "index", "spec", "schema"];
/// An overview with more endpoints than this only lists the groups.
const MAX_ROWS: usize = 150;
const FALLBACK_SERVER: &str = "https://api.example.com";

pub struct Site {
    pub pages: Vec<(String, String)>,
    pub has_hidden: bool,
}

struct Operation<'d> {
    method: String,
    path: &'d str,
    data: &'d Map<String, Value>,
    /// What all methods of this path share.
    shared: &'d Map<String, Value>,
    is_webhook: bool,
    title: String,
    /// The file without its extension, from the folder of the API.
    file: String,
}

struct Group<'d> {
    title: String,
    folder: Option<String>,
    about: Option<&'d Value>,
    operations: Vec<Operation<'d>>,
}

enum Wanted<'g, 'd> {
    Overview,
    Group(&'g str, &'g Group<'d>, usize),
    Operation(&'g Operation<'d>, usize),
}

struct Api<'d> {
    document: &'d Document,
    root: &'d Map<String, Value>,
    schemas: Schemas<'d>,
    folder: String,
    options: &'d ApiOptions,
}

pub fn pages(document: &Document, options: &ApiOptions) -> Site {
    let empty = Map::new();
    let root = document.root().as_object().unwrap_or(&empty);
    let folder = folder_of(&document.path);
    let api = Api {
        document,
        root,
        schemas: Schemas::new(document, Some(format!("/{folder}/objects.md"))),
        folder,
        options,
    };
    let (groups, has_hidden) = api.groups();
    let mut wanted = vec![Wanted::Overview];
    for (order, group) in groups.iter().enumerate() {
        wanted.extend(
            group
                .folder
                .as_deref()
                .map(|folder| Wanted::Group(folder, group, order + 1)),
        );
        let operations = group.operations.iter().enumerate();
        wanted.extend(operations.map(|(order, operation)| Wanted::Operation(operation, order + 1)));
    }
    let page = |wanted: Wanted| match wanted {
        Wanted::Overview => (api.source("index"), api.overview(&groups, has_hidden)),
        Wanted::Group(folder, group, order) => (api.source(&format!("{folder}/index")), api.group_page(group, order)),
        Wanted::Operation(operation, order) => (api.source(&operation.file), api.operation_page(operation, order)),
    };
    let mut pages: Vec<(String, String)> = wanted.into_par_iter().map(page).collect();
    if let Some(objects) = api.objects_page() {
        pages.push((api.source("objects"), objects));
    }
    let places = api.places(&groups);
    pages.par_iter_mut().for_each(|(_, text)| follow_anchors(text, &places));
    Site { pages, has_hidden }
}

fn follow_anchors(text: &mut String, places: &HashMap<String, String>) {
    const LINK: &str = "](#";
    if !text.contains(LINK) {
        return;
    }
    let own = LazyCell::new(|| -> HashSet<String> {
        let headings = text.lines().filter(|line| line.starts_with('#'));
        headings.map(heading_id).collect()
    });
    let mut out = String::with_capacity(text.len());
    let mut rest = text.as_str();
    while let Some(at) = rest.find(LINK) {
        out.push_str(&rest[..at + 2]);
        rest = &rest[at + 2..];
        let Some(end) = rest.find(')') else { break };
        let anchor = links::decode(&rest[1..end]).to_lowercase();
        if let Some(page) = places.get(&anchor).filter(|_| !own.contains(&anchor)) {
            out.push_str(page);
            rest = &rest[end..];
        }
    }
    out.push_str(rest);
    *text = out;
}

fn heading_id(line: &str) -> String {
    let given = line
        .trim_end()
        .strip_suffix('}')
        .and_then(|line| line.rsplit_once("{#"));
    given.map_or_else(
        || slugify(line.trim_start_matches('#').trim()),
        |(_, id)| id.to_string(),
    )
}

fn folder_of(path: &str) -> String {
    let stem = path.rsplit_once('.').map_or(path, |(stem, _)| stem);
    let (parent, name) = stem.rsplit_once('/').unwrap_or(("", stem));
    let is_generic = GENERIC.contains(&route::order_prefix(name).1.to_ascii_lowercase().as_str());
    match (parent, is_generic) {
        ("", true) => "api".into(),
        (_, true) => parent.into(),
        _ => stem.into(),
    }
}

impl<'d> Api<'d> {
    fn words(&self) -> &Words {
        &self.options.words
    }

    /// Where the anchors go that descriptions use for a reference on one page, such as `#tag/Orders` and `#get-an-order`.
    fn places(&self, groups: &[Group]) -> HashMap<String, String> {
        let mut places = HashMap::new();
        for group in groups {
            if let Some(folder) = &group.folder {
                let page = format!("/{}", self.source(&format!("{folder}/index")));
                places.insert(format!("tag/{}", group.title).to_lowercase(), page);
            }
            for operation in &group.operations {
                let page = format!("/{}", self.source(&operation.file));
                if let Some(id) = operation.data.get("operationId").and_then(Value::as_str) {
                    places.insert(format!("operation/{id}").to_lowercase(), page.clone());
                    places.insert(
                        format!("tag/{}/operation/{id}", group.title).to_lowercase(),
                        page.clone(),
                    );
                }
                places.entry(slugify(&operation.title)).or_insert(page);
            }
        }
        places
    }

    fn source(&self, name: &str) -> String {
        format!("{}/{name}.md", self.folder)
    }

    fn groups(&self) -> (Vec<Group<'d>>, bool) {
        let mut names = Names::default();
        for taken in ["index", "objects"] {
            names.unique(taken, taken);
        }
        let mut groups: Vec<Group> = Vec::new();
        let mut operations: Vec<Vec<(String, Operation)>> = Vec::new();
        let mut known: Vec<String> = Vec::new();
        for tag in self.root.get("tags").and_then(Value::as_array).into_iter().flatten() {
            let Some(name) = tag.get("name").and_then(Value::as_str) else {
                continue;
            };
            known.push(name.to_string());
            let title = ["x-displayName", "summary"]
                .iter()
                .find_map(|key| tag.get(*key)?.as_str());
            groups.push(Group {
                title: title.unwrap_or(name).to_string(),
                folder: Some(names.unique(&kebab(name), "group")),
                about: tag.get("description"),
                operations: Vec::new(),
            });
            operations.push(Vec::new());
        }
        let mut has_hidden = false;
        for (path, is_webhook, item) in self.path_items() {
            let Some(shared) = self.document.follow(item).value.as_object() else {
                continue;
            };
            for (method, data) in methods(shared) {
                let Some(data) = data.as_object() else { continue };
                if is_hidden(shared) || is_hidden(data) {
                    has_hidden = true;
                    continue;
                }
                let tag = data.get("tags").and_then(|tags| tags.as_array()?.first()?.as_str());
                let tag = tag.unwrap_or(if is_webhook { "Webhooks" } else { "" });
                let index = known.iter().position(|name| name == tag).unwrap_or_else(|| {
                    known.push(tag.to_string());
                    let is_named = !tag.is_empty();
                    groups.push(Group {
                        title: match tag {
                            "" => self.words().say("Endpoints").to_string(),
                            "Webhooks" if is_webhook => self.words().say("Webhooks").to_string(),
                            tag => tag.to_string(),
                        },
                        folder: is_named.then(|| names.unique(&kebab(tag), "group")),
                        about: None,
                        operations: Vec::new(),
                    });
                    operations.push(Vec::new());
                    known.len() - 1
                });
                let id = data.get("operationId").and_then(Value::as_str);
                let summary = data
                    .get("summary")
                    .and_then(Value::as_str)
                    .filter(|text| !text.trim().is_empty());
                let summary = summary.or_else(|| shared.get("summary")?.as_str());
                let title = summary.map(plain_line).or_else(|| id.map(title_of));
                let fixed = path
                    .split('/')
                    .filter(|part| !part.contains('{'))
                    .collect::<Vec<_>>()
                    .join(" ");
                let wanted = kebab(id.or(summary).unwrap_or(&format!("{method} {fixed}")));
                let method = method.to_ascii_uppercase();
                operations[index].push((
                    wanted,
                    Operation {
                        title: title.unwrap_or_else(|| path.to_string()),
                        method,
                        path,
                        data,
                        shared,
                        is_webhook,
                        file: String::new(),
                    },
                ));
            }
        }
        for (group, operations) in groups.iter_mut().zip(operations) {
            let mut inner = Names::default();
            for (wanted, mut operation) in operations {
                operation.file = match &group.folder {
                    Some(folder) => format!("{folder}/{}", inner.unique(&wanted, "operation")),
                    None => names.unique(&wanted, "operation"),
                };
                group.operations.push(operation);
            }
        }
        groups.retain(|group| !group.operations.is_empty());
        if groups.is_empty() {
            let message = "describes no operations".to_string();
            self.document.report("openapi/empty", message, &["paths"]);
        }
        (groups, has_hidden)
    }

    fn path_items(&self) -> impl Iterator<Item = (&'d str, bool, &'d Value)> {
        let items = |key: &str, is_webhook: bool| {
            let map = self.root.get(key).and_then(Value::as_object);
            map.into_iter()
                .flatten()
                .filter(|(name, _)| !name.starts_with("x-"))
                .map(move |(path, item)| (path.as_str(), is_webhook, item))
        };
        items("paths", false).chain(items("webhooks", true))
    }

    fn overview(&self, groups: &[Group], has_hidden: bool) -> String {
        let info = self.root.get("info");
        let text = |key: &str| info.and_then(|info| info.get(key)).and_then(Value::as_str);
        let title = text("title").map_or_else(|| self.words().say("API reference").to_string(), plain_line);
        let mut out = frontmatter(&[
            ("title", json!(title)),
            ("description", json!(text("summary"))),
            (
                "seoDescription",
                json!(first_paragraph(info.and_then(|info| info.get("description")))),
            ),
            (
                "badge",
                json!(text("version").map(|v| json!({"label": version_label(v), "tone": "note"}))),
            ),
        ]);
        let about = description(info.and_then(|info| info.get("description")), 2);
        let mut facts = String::new();
        let servers = self.servers(self.root);
        if !servers.is_empty() {
            facts.push_str(&self.words().heading("Servers"));
            for (url, about) in servers {
                let about = about
                    .map(|about| format!(": {}", plain_line(about)))
                    .unwrap_or_default();
                let _ = writeln!(facts, "- {}{about}", code(&url));
            }
            facts.push('\n');
        }
        if let Some(security) = self.root.get("security") {
            self.authorization(&mut facts, security);
        }
        let has_side = !about.is_empty() && !facts.is_empty();
        if has_side {
            let _ = write!(
                out,
                ":::::::operation{{overview}}\n{about}\n\n::::::samples\n{facts}::::::\n\n"
            );
        } else {
            push(&mut out, &about);
            out.push_str(&facts);
        }
        let single = groups.len() == 1;
        out.push_str(&self.words().heading("Endpoints"));
        let total: usize = groups.iter().map(|group| group.operations.len()).sum();
        let only_groups = total > MAX_ROWS && !single;
        for group in groups {
            if let (true, Some(folder)) = (only_groups, &group.folder) {
                let count = group.operations.len();
                let about = description(group.about, 4);
                let about = about.split("\n\n").next().unwrap_or_default().replace('\n', " ");
                let about = if about.is_empty() { about } else { format!(": {about}") };
                let _ = writeln!(out, "- [{}](./{folder}/index.md) ({count}){about}", label(&group.title));
                continue;
            }
            match &group.folder {
                Some(folder) if !single => {
                    let _ = write!(out, "### [{}](./{folder}/index.md)\n\n", label(&group.title));
                }
                _ if !single => {
                    let _ = write!(out, "### {}\n\n", group.title);
                }
                _ => {}
            }
            self.rows(&mut out, group, "./");
        }
        if only_groups {
            out.push('\n');
        }
        push(&mut out, &self.about_links(info, has_hidden).join(" · "));
        if has_side {
            out.push_str(":::::::\n");
        }
        out
    }

    /// Where the description itself is, who to ask, and what is allowed.
    fn about_links(&self, info: Option<&Value>, has_hidden: bool) -> Vec<String> {
        let text = |path: &str| info.and_then(|info| info.pointer(path)).and_then(Value::as_str);
        let link = |name: &str, url: &str| format!("[{}](<{}>)", label(name), url.replace(['<', '>', '\n'], ""));
        let mut links = Vec::new();
        if !has_hidden {
            let name = self.document.path.rsplit('/').next().unwrap_or(&self.document.path);
            links.push(format!(
                "[{}](/{} \"{name}\")",
                self.words().say("Download the OpenAPI file"),
                self.document.path.replace(' ', "%20")
            ));
        }
        let mail = text("/contact/email").map(|mail| format!("mailto:{mail}"));
        if let Some(url) = text("/contact/url").map(str::to_string).or(mail) {
            let name = text("/contact/name").unwrap_or_else(|| self.words().say("Contact"));
            links.push(link(name, &url));
        }
        if let Some(url) = text("/license/url") {
            links.push(link(
                text("/license/name").unwrap_or_else(|| self.words().say("License")),
                url,
            ));
        }
        if let Some(url) = text("/termsOfService") {
            links.push(link(self.words().say("Terms of service"), url));
        }
        links
    }

    fn rows(&self, out: &mut String, group: &Group, to: &str) {
        for operation in &group.operations {
            let deprecated = if is_deprecated(operation.data) {
                " deprecated"
            } else {
                ""
            };
            let _ = writeln!(
                out,
                "::endpoint[{}]{{to=\"{to}{}.md\"{deprecated}}}",
                endpoint_label(operation),
                operation.file
            );
        }
        out.push('\n');
    }

    fn group_page(&self, group: &Group, order: usize) -> String {
        let titles = group.operations.iter().map(|operation| operation.title.as_str());
        let about = first_paragraph(group.about).unwrap_or_else(|| {
            format!(
                "{}: {}",
                plain_line(&group.title),
                titles.collect::<Vec<_>>().join(", ")
            )
        });
        let mut out = frontmatter(&[
            ("title", json!(plain_line(&group.title))),
            ("order", json!(order)),
            ("seoDescription", json!(about)),
        ]);
        push(&mut out, &description(group.about, 2));
        self.rows(&mut out, group, "../");
        out
    }

    fn operation_page(&self, operation: &Operation, order: usize) -> String {
        let data = operation.data;
        let written = data.get("description").or_else(|| operation.shared.get("description"));
        let about = first_paragraph(written).unwrap_or_else(|| sentence(&operation.title));
        let mut out = frontmatter(&[
            ("title", json!(operation.title)),
            ("order", json!(order)),
            (
                "seoDescription",
                json!(format!("{} {}", sentence(&about), code(&endpoint_label(operation)))),
            ),
            (
                "badge",
                json!({"label": operation.method, "tone": tone(&operation.method), "plain": true}),
            ),
        ]);
        let servers = [data, operation.shared, self.root]
            .into_iter()
            .map(|from| self.servers(from));
        let servers = servers.into_iter().find(|list| !list.is_empty()).unwrap_or_default();
        let servers: Vec<String> = servers.into_iter().map(|(url, _)| url).collect();
        let server = servers.first().cloned().unwrap_or_default();
        out.push_str(":::::::operation\n");
        let mut attributes = Vec::new();
        if !operation.is_webhook && server.contains("://") {
            attributes.push(format!("server={}", json!(server)));
        }
        if let Some(request) = self.console(operation, &servers) {
            attributes.push(format!("request='{}'", attribute(&request)));
        }
        let attributes = if attributes.is_empty() {
            String::new()
        } else {
            format!("{{{}}}", attributes.join(" "))
        };
        let _ = write!(out, "::endpoint[{}]{attributes}\n\n", endpoint_label(operation));
        if is_deprecated(data) {
            let about = self.words().say("This endpoint may be removed in a later version.");
            let _ = write!(out, ":::deprecated\n{about}\n:::\n\n");
        }
        push(&mut out, &description(written, 3));
        if let Some(url) = data.get("externalDocs").and_then(|docs| docs.get("url")?.as_str()) {
            let about = data["externalDocs"].get("description").and_then(Value::as_str);
            let _ = write!(
                out,
                "[{}](<{url}>)\n\n",
                label(about.unwrap_or(self.words().say("More about this endpoint")))
            );
        }
        self.samples(&mut out, operation, &server);
        if let Some(security) = data
            .get("security")
            .or_else(|| self.root.get("security"))
            .filter(|_| !operation.is_webhook)
        {
            self.authorization(&mut out, security);
        }
        self.parameters(&mut out, operation);
        if let Some(body) = data.get("requestBody") {
            self.request_body(&mut out, body);
        }
        self.responses(&mut out, data);
        self.callbacks(&mut out, data);
        out.push_str(":::::::\n");
        out
    }

    fn servers(&self, from: &'d Map<String, Value>) -> Vec<(String, Option<&'d str>)> {
        let list = from.get("servers").and_then(Value::as_array).into_iter().flatten();
        list.filter_map(|server| {
            let mut url = server.get("url")?.as_str()?.to_string();
            for (name, variable) in server.get("variables").and_then(Value::as_object).into_iter().flatten() {
                if let Some(default) = variable.get("default") {
                    url = url.replace(&format!("{{{name}}}"), &sample::plain(default));
                }
            }
            Some((url, server.get("description").and_then(Value::as_str)))
        })
        .collect()
    }

    /// Each way to sign in, as the headers or parameters to send with it.
    fn schemes(&self, security: &'d Value) -> Vec<Vec<Scheme<'d>>> {
        let ways = security.as_array().into_iter().flatten().filter_map(Value::as_object);
        ways.map(|way| {
            let schemes = way.iter().filter_map(|(name, scopes)| {
                let schemes = self.root.get("components").and_then(|c| c.get("securitySchemes"));
                let Some(scheme) = schemes.and_then(|schemes| schemes.get(name)) else {
                    let message =
                        format!("uses the security scheme {name}, which is not in components.securitySchemes");
                    self.document
                        .report("openapi/missing-scheme", message, &["security", name]);
                    return None;
                };
                Some(Scheme::read(
                    name,
                    self.document.follow(scheme).value,
                    scopes,
                    self.words(),
                ))
            });
            schemes.collect()
        })
        .collect()
    }

    fn authorization(&self, out: &mut String, security: &'d Value) {
        let ways = self.schemes(security);
        let is_optional = ways.iter().any(Vec::is_empty);
        let ways: Vec<_> = ways.into_iter().filter(|way| !way.is_empty()).collect();
        if ways.is_empty() {
            return;
        }
        out.push_str(&self.words().heading("Authorization"));
        let choice = ways.len() > 1;
        let say = |english| self.words().say(english);
        match (is_optional, choice) {
            (true, true) => out.push_str(&format!("{} {}\n\n", say("Optional."), say("Use one of these."))),
            (true, false) => out.push_str(&format!("{}\n\n", say("Optional."))),
            (false, true) => out.push_str(&format!("{}\n\n", say("Use one of these."))),
            _ => {}
        }
        let any_required = !is_optional && !choice;
        out.push_str(":::fields\n");
        for way in &ways {
            for scheme in way {
                let required = if any_required || way.len() > 1 {
                    ", required"
                } else {
                    ""
                };
                let _ = writeln!(
                    out,
                    "- {} string in {}{required}: {}",
                    code(&scheme.name),
                    scheme.place,
                    scheme.about
                );
            }
        }
        out.push_str(":::\n\n");
    }

    fn parameter_list(&self, operation: &Operation<'d>) -> Vec<&'d Map<String, Value>> {
        let mut list: Vec<&Map<String, Value>> = Vec::new();
        for from in [operation.shared, operation.data] {
            for parameter in from.get("parameters").and_then(Value::as_array).into_iter().flatten() {
                let Some(parameter) = self.document.follow(parameter).value.as_object() else {
                    continue;
                };
                let same = |other: &&Map<String, Value>| {
                    other.get("name") == parameter.get("name") && other.get("in") == parameter.get("in")
                };
                match list.iter().position(same) {
                    Some(at) => list[at] = parameter,
                    None => list.push(parameter),
                }
            }
        }
        let ignored = ["accept", "content-type", "authorization"];
        list.retain(|parameter| {
            let name = parameter.get("name").and_then(Value::as_str).unwrap_or_default();
            let in_header = parameter.get("in").and_then(Value::as_str) == Some("header");
            !name.is_empty() && !is_hidden(parameter) && !(in_header && ignored.contains(&name.to_lowercase().as_str()))
        });
        list
    }

    fn parameters(&self, out: &mut String, operation: &Operation<'d>) {
        let list = self.parameter_list(operation);
        let places = [
            ("path", "Path parameters"),
            ("query", "Query parameters"),
            ("querystring", "Query"),
            ("header", "Headers"),
            ("cookie", "Cookies"),
        ];
        for (place, title) in places {
            let of_place = list
                .iter()
                .filter(|p| p.get("in").and_then(Value::as_str) == Some(place));
            let fields: Vec<(Field, Value)> = of_place
                .map(|parameter| self.parameter(parameter, place == "path"))
                .collect();
            if fields.is_empty() {
                continue;
            }
            let _ = write!(
                out,
                "{}:::fields\n{}\n:::\n\n",
                self.words().heading(title),
                self.schemas.fields(&fields, Direction::Request).trim_end()
            );
        }
    }

    fn parameter(&self, parameter: &'d Map<String, Value>, in_path: bool) -> (Field<'d>, Value) {
        let flag = |key: &str| parameter.get(key) == Some(&Value::Bool(true));
        let field = Field {
            name: parameter.get("name").and_then(Value::as_str).unwrap_or_default(),
            required: in_path || flag("required"),
            deprecated: flag("deprecated"),
            description: parameter.get("description"),
            place: None,
            example: self.first_example(parameter),
        };
        (field, schema_of(parameter))
    }

    fn first_example(&self, holder: &'d Map<String, Value>) -> Option<&'d Value> {
        holder.get("example").or_else(|| {
            let (_, first) = holder.get("examples")?.as_object()?.iter().next()?;
            self.document.follow(first).value.get("value")
        })
    }

    fn request_body(&self, out: &mut String, body: &'d Value) {
        let Some(body) = self.document.follow(body).value.as_object() else {
            return;
        };
        out.push_str(&self.words().heading("Body"));
        push(out, &description(body.get("description"), 3));
        let required = body.get("required") == Some(&Value::Bool(true));
        self.content(out, body, Direction::Request, !required, None);
    }

    /// Every distinct schema among the content types, each with its own fields.
    fn content(
        &self,
        out: &mut String,
        holder: &'d Map<String, Value>,
        direction: Direction,
        optional: bool,
        prefix: Option<&str>,
    ) {
        let media = holder.get("content").and_then(Value::as_object).into_iter().flatten();
        let mut distinct: Vec<(Vec<&str>, Value)> = Vec::new();
        for (kind, media) in media {
            let schema = media.as_object().map_or(Value::Null, schema_of);
            match distinct.iter_mut().find(|(_, known)| *known == schema) {
                Some((kinds, _)) => kinds.push(kind),
                None => distinct.push((vec![kind], schema)),
            }
        }
        for (i, (kinds, schema)) in distinct.iter().enumerate() {
            let kinds: Vec<String> = kinds.iter().map(|kind| code(kind)).collect();
            let type_name = self.schemas.type_of(schema);
            let _ = write!(out, "{}", kinds.join(", "));
            if type_name != "any" {
                let _ = write!(out, ", {type_name}");
            }
            if optional {
                let _ = write!(out, ", {}", self.words().say("optional"));
            }
            out.push_str("\n\n");
            let list = self.schemas.list(schema, direction);
            if list.trim().is_empty() {
                let about = schema.get("description").filter(|_| type_name != "object");
                push(out, &description(about, 4));
                continue;
            }
            let prefix = match (prefix, i) {
                (None, 0) => String::new(),
                (None, _) => format!("{{prefix=body-{}}}", i + 1),
                (Some(prefix), 0) => format!("{{prefix={prefix}}}"),
                (Some(prefix), _) => format!("{{prefix={prefix}-{}}}", i + 1),
            };
            let _ = write!(out, ":::fields{prefix}\n{}\n:::\n\n", list.trim_end());
        }
    }

    fn responses(&self, out: &mut String, data: &'d Map<String, Value>) {
        let Some(responses) = data.get("responses").and_then(Value::as_object) else {
            return;
        };
        let list: Vec<_> = responses
            .iter()
            .filter(|(status, _)| !status.starts_with("x-"))
            .collect();
        if list.is_empty() {
            return;
        }
        out.push_str(&self.words().heading("Responses"));
        let mut open = list.iter().position(|(status, _)| status.starts_with('2')).or(Some(0));
        for (i, (status, response)) in list.iter().enumerate() {
            let Some(response) = self.document.follow(response).value.as_object() else {
                continue;
            };
            let about = description(response.get("description"), 4);
            let (first, rest) = about.split_once('\n').unwrap_or((&about, ""));
            let id = format!("response-{}", status.to_lowercase());
            let attribute = if open.take_if(|open| *open == i).is_some() {
                " open"
            } else {
                ""
            };
            let shown = if status.as_str() == "default" {
                self.words().say("Default")
            } else {
                status
            };
            let _ = writeln!(
                out,
                "::::details[:badge[{shown}]{{tone={} plain}} {}]{{id={id}{attribute}}}",
                status_tone(status),
                label(if first.is_empty() {
                    self.words().say(status_name(status))
                } else {
                    first
                })
            );
            push(out, rest.trim());
            let headers = response.get("headers").and_then(Value::as_object).into_iter().flatten();
            let headers: Vec<(Field, Value)> = headers
                .filter_map(|(name, header)| {
                    let header = self.document.follow(header).value.as_object()?;
                    let (field, schema) = self.parameter(header, false);
                    let field = Field {
                        name,
                        required: false,
                        place: Some("header"),
                        ..field
                    };
                    Some((field, schema))
                })
                .collect();
            if !headers.is_empty() {
                let list = self.schemas.fields(&headers, Direction::Response);
                let _ = write!(out, ":::fields{{prefix={id}-header}}\n{}\n:::\n\n", list.trim_end());
            }
            let at = out.len();
            self.content(out, response, Direction::Response, false, Some(&id));
            if out.len() == at && headers.is_empty() && rest.is_empty() {
                let _ = write!(out, "{}\n\n", self.words().say("No content."));
            }
            out.push_str("::::\n\n");
        }
    }

    fn callbacks(&self, out: &mut String, data: &'d Map<String, Value>) {
        let callbacks = data.get("callbacks").and_then(Value::as_object).into_iter().flatten();
        let mut heading = Some(self.words().heading("Callbacks"));
        for (name, callback) in callbacks {
            let items = self.document.follow(callback).value.as_object().into_iter().flatten();
            for (address, item) in items.filter(|(address, _)| !address.starts_with("x-")) {
                let Some(item) = self.document.follow(item).value.as_object() else {
                    continue;
                };
                for (method, operation) in methods(item) {
                    let Some(operation) = operation.as_object() else {
                        continue;
                    };
                    out.push_str(&heading.take().unwrap_or_default());
                    let id = format!("callback-{}", kebab(name));
                    let summary = operation.get("summary").and_then(Value::as_str).unwrap_or(name);
                    let _ = writeln!(out, "::::details[{}]{{id={id}}}", label(summary));
                    let request = code(&format!("{} {address}", method.to_uppercase()));
                    let _ = write!(
                        out,
                        "{}\n\n",
                        self.words()
                            .fill("Your server receives {request}.", &[("request", &request)])
                    );
                    push(out, &description(operation.get("description"), 4));
                    let body = operation
                        .get("requestBody")
                        .map(|body| self.document.follow(body).value);
                    if let Some(body) = body.and_then(Value::as_object) {
                        self.content(out, body, Direction::Response, false, Some(&id));
                    }
                    out.push_str("::::\n\n");
                }
            }
        }
    }

    fn samples(&self, out: &mut String, operation: &Operation<'d>, server: &str) {
        let mut request = String::new();
        let body = self.body_sample(operation.data);
        if operation.is_webhook {
            if let Some((_, value)) = &body {
                request = fence("json", self.words().say("Payload"), &sample::pretty(value));
            }
        } else if let Some(given) = given_samples(operation.data) {
            request = given;
        } else {
            let sample = self.request(operation, server, body);
            for language in &self.options.samples {
                request.push_str(&match language {
                    Language::Curl => fence("sh", "curl", &sample::curl(&sample)),
                    Language::Javascript => fence("js", "JavaScript", &sample::javascript(&sample)),
                    Language::Python => fence("python", "Python", &sample::python(&sample)),
                    Language::Go => fence("go", "Go", &sample::go(&sample)),
                    Language::Php => fence("php", "PHP", &sample::php(&sample)),
                    Language::Ruby => fence("ruby", "Ruby", &sample::ruby(&sample)),
                    Language::Java => {
                        sample::java(&sample).map_or_else(String::new, |code| fence("java", "Java", &code))
                    }
                });
            }
        }
        let mut response = String::new();
        let mut notes = Vec::new();
        let responses = operation
            .data
            .get("responses")
            .and_then(Value::as_object)
            .into_iter()
            .flatten();
        for (status, value) in responses.filter(|_| !operation.is_webhook) {
            let Some(value) = self.document.follow(value).value.as_object() else {
                continue;
            };
            let Some((kind, example)) = self.media_example(value, Direction::Response) else {
                continue;
            };
            let title = if status == "default" {
                self.words().say("Default")
            } else {
                status
            };
            let about = value.get("description").and_then(Value::as_str).unwrap_or_default();
            let about = about.lines().next().map(plain_line).filter(|about| !about.is_empty());
            notes.push(about.unwrap_or_else(|| self.words().say(status_name(status)).to_string()));
            response.push_str(&match example {
                Value::String(text) if !is_json(kind) => fence(language_of(kind), title, &text),
                example => fence("json", title, &sample::pretty(&example)),
            });
        }
        if request.is_empty() && response.is_empty() {
            return;
        }
        out.push_str("::::::samples\n");
        if !request.is_empty() {
            let _ = write!(
                out,
                ":::::code-group[{}]{{syncKey=api-language picker alternatives}}\n{request}:::::\n\n",
                self.words().say("Request")
            );
        }
        if !response.is_empty() {
            let _ = write!(
                out,
                ":::::code-group[{}]{{notes='{}'}}\n{response}:::::\n",
                self.words().say("Response"),
                attribute(&json!(notes))
            );
        }
        out.push_str("::::::\n\n");
    }

    /// The first example of the preferred content type: one that was written, or one made from the schema.
    fn media_example(&self, holder: &'d Map<String, Value>, direction: Direction) -> Option<(&'d str, Value)> {
        let content = holder.get("content")?.as_object()?;
        let (kind, media) = content
            .iter()
            .find(|(kind, _)| is_json(kind))
            .or_else(|| content.iter().next())?;
        let media = media.as_object()?;
        if let Some(example) = self.first_example(media) {
            return Some((kind, example.clone()));
        }
        let schema = media.get("schema")?;
        let example = self.schemas.example(schema, direction);
        let is_file = |schema: &Value| self.schemas.type_of(schema).contains("(binary)");
        (is_json(kind) || direction == Direction::Request || example.is_string() && !is_file(schema))
            .then_some((kind, example))
    }

    /// A name such as `ORDER_ID` says more than "string" where the reader has to fill something in.
    fn stand_in(&self, name: &str, schema: &Value) -> Value {
        match self.schemas.example(schema, Direction::Request) {
            Value::String(text) if text == "string" => json!(kebab(name).replace('-', "_").to_uppercase()),
            example => example,
        }
    }

    fn body_sample(&self, data: &'d Map<String, Value>) -> Option<(&'d str, Value)> {
        let body = self.document.follow(data.get("requestBody")?).value.as_object()?;
        self.media_example(body, Direction::Request)
    }

    fn request(&self, operation: &Operation<'d>, server: &str, body: Option<(&'d str, Value)>) -> Request {
        let mut path = operation.path.to_string();
        let mut query = Vec::new();
        let mut headers = Vec::new();
        let security = operation.data.get("security").or_else(|| self.root.get("security"));
        let way = security
            .map(|security| self.schemes(security))
            .and_then(|ways| ways.into_iter().next());
        for scheme in way.into_iter().flatten() {
            match scheme.place {
                "query" => query.push(format!("{}={}", scheme.name, scheme.sample)),
                "cookie" => headers.push(("Cookie".into(), format!("{}={}", scheme.name, scheme.sample))),
                _ => headers.push((scheme.name, scheme.sample)),
            }
        }
        for parameter in self.parameter_list(operation) {
            let name = parameter.get("name").and_then(Value::as_str).unwrap_or_default();
            let place = parameter.get("in").and_then(Value::as_str).unwrap_or_default();
            let given = self.first_example(parameter);
            let required = parameter.get("required") == Some(&Value::Bool(true));
            if place != "path" && !required && given.is_none() {
                continue;
            }
            let value = given
                .cloned()
                .unwrap_or_else(|| self.stand_in(name, &schema_of(parameter)));
            match place {
                "path" => path = path.replace(&format!("{{{name}}}"), &sample::encode(&sample::plain(&value))),
                "query" => query.extend(query_parts(name, &value, parameter)),
                "header" => headers.push((name.to_string(), sample::plain(&value))),
                "cookie" => headers.push(("Cookie".into(), format!("{name}={}", sample::plain(&value)))),
                _ => {}
            }
        }
        let body = match body {
            None => Body::None,
            Some((kind, value)) if is_json(kind) => {
                headers.push(("Content-Type".into(), kind.to_string()));
                Body::Json(value)
            }
            Some(("application/x-www-form-urlencoded", value)) => Body::Form(sample::flat(&value)),
            Some((kind, value)) if kind.starts_with("multipart/") => {
                let fields = sample::flat(&value).into_iter();
                Body::Multipart(
                    fields
                        .map(|(name, value)| {
                            let is_file = value == "<file>";
                            let value = if is_file { format!("{name}.bin") } else { value };
                            (name, value, is_file)
                        })
                        .collect(),
                )
            }
            Some((kind, value)) => {
                headers.push(("Content-Type".into(), kind.to_string()));
                Body::Raw(sample::plain(&value))
            }
        };
        let server = match server {
            server if server.contains("://") => server.trim_end_matches('/').to_string(),
            local => format!("{FALLBACK_SERVER}{}", local.trim_end_matches('/')),
        };
        let query = if query.is_empty() {
            String::new()
        } else {
            format!("?{}", query.join("&"))
        };
        Request {
            method: operation.method.clone(),
            url: format!("{server}{path}{query}"),
            headers,
            body,
        }
    }

    /// Shared objects that pages link to: ones that contain themselves, or that sit too deep to unfold.
    fn objects_page(&self) -> Option<String> {
        let mut sections = std::collections::BTreeMap::new();
        let mut done = BTreeSet::new();
        loop {
            let next: Vec<String> = self
                .schemas
                .take_wanted()
                .into_iter()
                .filter(|id| done.insert(id.clone()))
                .collect();
            if next.is_empty() {
                break;
            }
            let section = |id: String| {
                let schema = json!({ "$ref": id });
                let name = Schemas::name_of(&id).to_string();
                let mut text = format!("## {} {{#{}}}\n\n", code(&name), self.schemas.anchor(&id));
                push(
                    &mut text,
                    &description(self.document.follow(&schema).value.get("description"), 3),
                );
                let list = self.schemas.list(&schema, Direction::Response);
                let _ = write!(text, ":::fields\n{}\n:::\n\n", list.trim_end());
                ((name, id), text)
            };
            sections.par_extend(next.into_par_iter().map(section));
        }
        if sections.is_empty() {
            return None;
        }
        let mut out = frontmatter(&[
            ("title", json!(self.words().say("Objects"))),
            (
                "description",
                json!(self.words().say("Objects that several endpoints share.")),
            ),
        ]);
        out.extend(sections.into_values());
        Some(out)
    }
}

struct Scheme<'d> {
    name: String,
    place: &'d str,
    sample: String,
    about: String,
}

impl<'d> Scheme<'d> {
    fn read(id: &str, scheme: &'d Value, scopes: &Value, words: &Words) -> Self {
        let text = |key: &str| scheme.get(key).and_then(Value::as_str);
        let about = text("description").map(plain_line).unwrap_or_default();
        let with = |usage: &str| {
            if about.is_empty() {
                usage.to_string()
            } else {
                format!("{usage} {about}")
            }
        };
        if text("type") == Some("apiKey") {
            return Scheme {
                name: text("name").unwrap_or(id).to_string(),
                place: text("in").unwrap_or("header"),
                sample: "YOUR_KEY".into(),
                about: if about.is_empty() {
                    words.say("Your key.").into()
                } else {
                    about
                },
            };
        }
        let (sample, usage) = match (text("type"), text("scheme").unwrap_or_default().to_lowercase().as_str()) {
            (Some("http"), "basic") => ("Basic YOUR_CREDENTIALS", "`Basic` and your `name:password` in base64."),
            (Some("oauth2"), _) => ("Bearer YOUR_TOKEN", "`Bearer` and an OAuth 2 access token."),
            _ => ("Bearer YOUR_TOKEN", "`Bearer` and your token."),
        };
        let scopes: Vec<String> = scopes
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(Value::as_str)
            .map(code)
            .collect();
        let mut about = with(words.say(usage));
        if !scopes.is_empty() {
            about = format!(
                "{} {}",
                sentence(&about),
                words.fill("Needs {scopes}.", &[("scopes", &scopes.join(", "))])
            );
        }
        Scheme {
            name: "Authorization".into(),
            place: "header",
            sample: sample.into(),
            about,
        }
    }
}

fn methods(item: &Map<String, Value>) -> impl Iterator<Item = (&str, &Value)> {
    let more = item
        .get("additionalOperations")
        .and_then(Value::as_object)
        .into_iter()
        .flatten();
    let known = item
        .iter()
        .filter(|(name, _)| METHODS.contains(&name.as_str()) || *name == "query");
    known.chain(more).map(|(name, operation)| (name.as_str(), operation))
}

fn is_hidden(map: &Map<String, Value>) -> bool {
    HIDDEN.iter().any(|key| map.get(*key) == Some(&Value::Bool(true)))
}

fn is_deprecated(map: &Map<String, Value>) -> bool {
    map.get("deprecated") == Some(&Value::Bool(true))
}

/// The schema of a parameter, header or content type.
fn schema_of(holder: &Map<String, Value>) -> Value {
    let inner = || holder.get("content")?.as_object()?.values().next()?.get("schema");
    let schema = holder.get("schema").or_else(|| holder.get("itemSchema")).or_else(inner);
    schema.cloned().unwrap_or(Value::Null)
}

/// JSON for an attribute between single quotes.
fn attribute(value: &Value) -> String {
    value.to_string().replace('\'', "\\u0027")
}

fn endpoint_label(operation: &Operation) -> String {
    format!("{} {}", operation.method, label(operation.path))
}

fn version_label(version: &str) -> String {
    if version.starts_with(|c: char| c.is_ascii_digit()) {
        return format!("v{version}");
    }
    version.to_string()
}

fn tone(method: &str) -> &'static str {
    match method {
        "GET" | "QUERY" => "info",
        "POST" => "success",
        "PUT" => "warning",
        "PATCH" => "special",
        "DELETE" => "danger",
        _ => "note",
    }
}

fn status_tone(status: &str) -> &'static str {
    match status.as_bytes().first() {
        Some(b'2') => "success",
        Some(b'3') => "info",
        Some(b'4') => "warning",
        Some(b'5') => "danger",
        _ => "note",
    }
}

fn status_name(status: &str) -> &'static str {
    match status {
        "200" => "OK",
        "201" => "Created",
        "202" => "Accepted",
        "204" => "No content",
        "304" => "Not modified",
        "400" => "Bad request",
        "401" => "Not signed in",
        "403" => "Not allowed",
        "404" => "Not found",
        "409" => "Conflict",
        "422" => "Not valid",
        "429" => "Too many requests",
        "500" => "Server error",
        _ => "Response",
    }
}

fn is_json(kind: &str) -> bool {
    let kind = kind.split(';').next().unwrap_or(kind).trim();
    kind.ends_with("/json") || kind.ends_with("+json") || kind == "*/*"
}

fn language_of(kind: &str) -> &'static str {
    match kind.split(';').next().unwrap_or(kind).trim() {
        kind if kind.contains("xml") => "xml",
        "text/html" => "html",
        "text/csv" => "csv",
        kind if kind.contains("yaml") => "yaml",
        _ => "text",
    }
}

fn query_parts(name: &str, value: &Value, parameter: &Map<String, Value>) -> Vec<String> {
    let explode = parameter.get("explode") != Some(&Value::Bool(false));
    let is_deep = parameter.get("style").and_then(Value::as_str) == Some("deepObject");
    let part = |name: &str, value: &Value| format!("{name}={}", sample::encode(&sample::plain(value)));
    match value {
        Value::Array(items) if explode => items.iter().map(|item| part(name, item)).collect(),
        Value::Object(map) if is_deep => map
            .iter()
            .map(|(key, value)| part(&format!("{name}[{key}]"), value))
            .collect(),
        Value::Object(map) if explode => map.iter().map(|(key, value)| part(key, value)).collect(),
        value => vec![part(name, value)],
    }
}

/// Samples that the author wrote, in the field that most tools read.
fn given_samples(data: &Map<String, Value>) -> Option<String> {
    let list = data
        .get("x-codeSamples")
        .or_else(|| data.get("x-code-samples"))?
        .as_array()?;
    let samples = list.iter().filter_map(|sample| {
        let language = sample.get("lang")?.as_str()?;
        let title = sample.get("label").and_then(Value::as_str).unwrap_or(language);
        let tag = match language.to_lowercase().as_str() {
            "curl" | "shell" => "sh".to_string(),
            "node" | "node.js" => "js".to_string(),
            "c#" => "csharp".to_string(),
            other => other.replace(' ', "-"),
        };
        Some(fence(&tag, title, sample.get("source")?.as_str()?))
    });
    Some(samples.collect::<String>()).filter(|samples| !samples.is_empty())
}

fn fence(language: &str, title: &str, text: &str) -> String {
    let longest = text.split(|c| c != '`').map(str::len).max().unwrap_or(0);
    let marks = "`".repeat(longest.max(2) + 1);
    format!(
        "{marks}{language} title={}\n{}\n{marks}\n\n",
        json!(title),
        text.trim_end()
    )
}

fn frontmatter(fields: &[(&str, Value)]) -> String {
    let mut out = String::from("---\n");
    for (name, value) in fields.iter().filter(|(_, value)| !value.is_null()) {
        let _ = writeln!(out, "{name}: {value}");
    }
    out.push_str("---\n\n");
    out
}

fn push(out: &mut String, text: &str) {
    if !text.is_empty() {
        out.push_str(text);
        out.push_str("\n\n");
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::content::Content;
    use crate::diagnostic::Diagnostic;

    fn site(spec: &Value) -> (Vec<(String, String)>, bool, Vec<Diagnostic>) {
        let text = spec.to_string();
        let mut problems = Vec::new();
        let document = Document::load(&Content::new("."), "api.json", &text, &Words::default(), &mut problems).unwrap();
        let Site { pages, has_hidden } = pages(&document, &ApiOptions::default());
        problems.extend(document.take_problems());
        (pages, has_hidden, problems)
    }

    fn api(more: Value) -> Value {
        let mut api = json!({ "openapi": "3.1.0", "info": { "title": "T", "version": "1" } });
        api.as_object_mut().unwrap().extend(more.as_object().unwrap().clone());
        api
    }

    fn page<'p>(pages: &'p [(String, String)], name: &str) -> &'p str {
        let names: Vec<&String> = pages.iter().map(|(name, _)| name).collect();
        &pages
            .iter()
            .find(|(source, _)| source == name)
            .unwrap_or_else(|| panic!("no {name} in {names:?}"))
            .1
    }

    #[test]
    fn folders() {
        assert_eq!(folder_of("openapi.yaml"), "api");
        assert_eq!(folder_of("shop/openapi.yaml"), "shop");
        assert_eq!(folder_of("shop/02-Swagger.json"), "shop");
        assert_eq!(folder_of("shop/orders.json"), "shop/orders");
    }

    #[test]
    fn objects_with_almost_the_same_name_have_their_own_place() {
        let looped = |name: &str| {
            let next = json!({ "$ref": format!("#/components/schemas/{name}") });
            json!({ "type": "object", "properties": { "next": next } })
        };
        let gives = |name: &str| {
            let schema = json!({ "$ref": format!("#/components/schemas/{name}") });
            json!({ "get": { "responses": { "200": { "content": { "application/json": { "schema": schema } } } } } })
        };
        let (pages, _, _) = site(&api(json!({
            "paths": { "/b": gives("lampPart"), "/a": gives("LampPart") },
            "components": { "schemas": { "lampPart": looped("lampPart"), "LampPart": looped("LampPart") } },
        })));
        assert!(page(&pages, "api/get-a.md").contains("(/api/objects.md#lamp-part)"));
        assert!(page(&pages, "api/get-b.md").contains("(/api/objects.md#lamp-part-2)"));
        let objects = page(&pages, "api/objects.md");
        assert!(objects.contains("## `LampPart` {#lamp-part}\n") && objects.contains("## `lampPart` {#lamp-part-2}\n"));
    }

    #[test]
    fn untagged_and_unnamed_operations() {
        let (pages, _, _) = site(&api(json!({ "paths": {
            "/a/{id}": { "get": { "responses": {} }, "post": { "tags": ["Index"], "summary": "Same" } },
            "/b/{id}": { "get": { "operationId": "same", "tags": ["Index"] } },
            "/": { "get": {} },
        } })));
        assert!(page(&pages, "api/get-a.md").contains("title: \"/a/{id}\""));
        page(&pages, "api/get.md");
        page(&pages, "api/group/same.md");
        page(&pages, "api/group/same-2.md");
    }

    #[test]
    fn recursion_leads_to_the_objects_page_with_its_own_heading() {
        let node = json!({ "type": "object", "properties": { "next": { "$ref": "#/components/schemas/a_b" }, "other": { "$ref": "#/components/schemas/aB" } } });
        let (pages, _, _) = site(&api(json!({
            "paths": { "/n": { "get": { "operationId": "n", "responses": { "200": { "description": "", "content": {
                "application/json": { "schema": { "$ref": "#/components/schemas/aB" } } } } } } } },
            "components": { "schemas": { "aB": node, "a_b": node } },
        })));
        let objects = page(&pages, "api/objects.md");
        assert!(objects.contains("{#a-b}") && objects.contains("{#a-b-2}"), "{objects}");
        assert!(page(&pages, "api/n.md").contains("objects.md#a-b"));
    }

    #[test]
    fn anchors_for_one_long_page_lead_to_the_right_page() {
        let (pages, _, _) = site(&api(json!({ "tags": [{ "name": "Shop orders" }], "paths": {
            "/a": { "get": { "operationId": "getA", "tags": ["Shop orders"], "summary": "Get an A", "description":
                "[1](#operation/getB) [2](#tag/Shop%20orders) [3](#get-b) [4](#notes) [5](#nope) [6](#\n\n# Notes" } },
            "/b": { "get": { "operationId": "getB", "summary": "Get B" } },
        } })));
        let text = page(&pages, "api/shop-orders/get-a.md");
        for link in [
            "[1](/api/get-b.md)",
            "[2](/api/shop-orders/index.md)",
            "[3](/api/get-b.md)",
            "[4](#notes)",
            "[5](#nope)",
        ] {
            assert!(text.contains(link), "{link} in {text}");
        }
    }

    #[test]
    fn broken_shapes_do_not_panic() {
        for paths in [
            json!(null),
            json!([]),
            json!({ "/a": null, "/b": { "get": 1 }, "/c": { "$ref": "#/paths/~1c" } }),
            json!({ "/a": { "parameters": 1, "get": { "tags": 3, "parameters": [1, {}, { "name": "x" }], "requestBody": 4,
                "responses": [], "security": [{ "nope": 1 }], "servers": {}, "callbacks": { "x": 1 } } } }),
            json!({ "/a": { "get": { "responses": { "200": 1, "x-a": 2, "default": { "content": { "a": null, "b": { "schema": true } } } } } } }),
        ] {
            site(&api(json!({ "paths": paths })));
        }
    }

    #[test]
    fn texts_cannot_break_out_of_the_page() {
        let (pages, _, _) = site(&api(json!({ "paths": { "/a": { "get": {
            "operationId": "a",
            "summary": "Quote \" and: colon",
            "description": "::::::::\n<Evil />\n:::note\nunclosed",
            "parameters": [{ "name": "a`b", "in": "query", "description": "- one\n- two\n\n# Title", "schema": { "type": "string" } }],
        } } } })));
        let text = page(&pages, "api/a.md");
        assert!(text.contains(r#"title: "Quote \" and: colon""#), "{text}");
        assert!(!text.contains("\n::::::::\n"), "{text}");
        assert!(text.trim_end().ends_with("\n:::::::"));
    }
}
