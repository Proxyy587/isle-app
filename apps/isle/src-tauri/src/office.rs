//! Excel files (.xlsx), written by hand: a zip of a few small XML files, so no library is needed. Only what a good plain
//! table needs: a heading that stays in view, columns as wide as their words, dates, money and percent, totals, formulas.
use serde::Deserialize;

#[derive(Deserialize, Default, Clone)]
pub struct Sheet { pub name: String, #[serde(default)] pub head: Vec<String>, #[serde(default)] pub looks: Vec<String>, #[serde(default)] pub rows: Vec<Vec<serde_json::Value>>, #[serde(default)] pub total: bool }

fn esc(s: &str) -> String {
    let mut o = String::with_capacity(s.len() + 8);
    for c in s.chars() { match c { '&' => o.push_str("&amp;"), '<' => o.push_str("&lt;"), '>' => o.push_str("&gt;"), '"' => o.push_str("&quot;"), '\n' | '\t' => o.push(c), c if (c as u32) < 32 || matches!(c as u32, 0xFFFE | 0xFFFF) => {} c => o.push(c) } }
    o
}
/// 0 is "A", 26 is "AA".
fn col(mut n: usize) -> String { let mut s = String::new(); loop { s.insert(0, (b'A' + (n % 26) as u8) as char); if n < 26 { return s; } n = n / 26 - 1; } }
/// "2026-01-05" as the day number Excel counts in.
fn day(s: &str) -> Option<i64> {
    let b = s.trim(); if b.len() != 10 || b.as_bytes()[4] != b'-' || b.as_bytes()[7] != b'-' { return None; }
    let (y, m, d): (i64, i64, i64) = (b.get(..4)?.parse().ok()?, b.get(5..7)?.parse().ok()?, b.get(8..)?.parse().ok()?);
    if !(1901..=9999).contains(&y) || !(1..=12).contains(&m) || !(1..=31).contains(&d) { return None; }
    let (y, m) = if m <= 2 { (y - 1, m + 9) } else { (y, m - 3) }; // days from a civil date, counted from 1 March
    let (era, yoe) = (y.div_euclid(400), y.rem_euclid(400));
    Some(era * 146_097 + yoe * 365 + yoe / 4 - yoe / 100 + (153 * m + 2) / 5 + d - 1 - 719_468 + 25_569)
}
/// A name Excel accepts, and only once in a file.
fn title(raw: &str, had: &[String]) -> String {
    let t: String = raw.chars().map(|c| if r"[]:*?/\".contains(c) || c.is_control() { ' ' } else { c }).collect::<String>().trim().trim_matches('\'').chars().take(27).collect();
    let t = if t.is_empty() { "Sheet".to_string() } else { t };
    (1..).map(|n| if n == 1 { t.clone() } else { format!("{t} {n}") }).find(|n| !had.iter().any(|h| h.eq_ignore_ascii_case(n))).unwrap()
}
#[derive(Clone, Copy, PartialEq)]
enum Look { Plain, Date, Percent, Money(usize) }

/// The whole file.
pub fn xlsx(sheets: &[Sheet]) -> Vec<u8> {
    let (mut names, mut money, mut parts): (Vec<String>, Vec<String>, Vec<(String, String)>) = (vec![], vec![], vec![]);
    for (i, s) in sheets.iter().enumerate() {
        names.push(title(&s.name, &names));
        let wide = s.rows.iter().map(Vec::len).max().unwrap_or(0).max(s.head.len());
        let looks: Vec<Look> = (0..wide).map(|c| match s.looks.get(c).map(|x| x.trim()).unwrap_or("") {
            "" => Look::Plain, x if x.eq_ignore_ascii_case("date") => Look::Date, "%" | "percent" => Look::Percent,
            x if x.eq_ignore_ascii_case("text") || x.eq_ignore_ascii_case("number") => Look::Plain,
            x => { let sign = if x.eq_ignore_ascii_case("money") { "" } else { x }.to_string(); Look::Money(money.iter().position(|m| *m == sign).unwrap_or_else(|| { money.push(sign); money.len() - 1 })) }
        }).collect();
        let (mut xml, mut r, mut widths, mut sums) = (String::new(), 0usize, vec![6usize; wide], vec![0f64; wide]);
        // Styles: 0 plain, 1 heading, 2 date, 3 percent, 4 bold, then two for each currency: as it is, and in the total.
        if !s.head.is_empty() { r += 1; xml += &format!("<row r=\"{r}\">"); for (c, h) in s.head.iter().enumerate() { widths[c] = widths[c].max(h.chars().count() + 2); xml += &text(c, r, h, 1); } xml += "</row>"; }
        let from = r + 1;
        for row in &s.rows {
            r += 1; xml += &format!("<row r=\"{r}\">");
            for (c, v) in row.iter().enumerate() {
                let at = format!("{}{r}", col(c));
                let style = match looks[c] { Look::Plain => 0, Look::Date => 2, Look::Percent => 3, Look::Money(m) => 5 + m * 2 };
                match v {
                    serde_json::Value::Number(n) => { let n = n.as_f64().unwrap_or(0.0); sums[c] += n; widths[c] = widths[c].max(format!("{n:.2}").len() + 4); xml += &format!("<c r=\"{at}\" s=\"{style}\"><v>{n}</v></c>"); }
                    serde_json::Value::Bool(b) => xml += &format!("<c r=\"{at}\" t=\"b\"><v>{}</v></c>", u8::from(*b)),
                    serde_json::Value::String(t) if t.is_empty() => {}
                    serde_json::Value::String(t) => {
                        widths[c] = widths[c].max(t.lines().map(|l| l.chars().count()).max().unwrap_or(0) + 2);
                        if let Some(d) = (looks[c] == Look::Date).then(|| day(t)).flatten() { xml += &format!("<c r=\"{at}\" s=\"2\"><v>{d}</v></c>"); }
                        else if let Some(f) = t.strip_prefix('=').filter(|f| safe(f)) { widths[c] = widths[c].min(14).max(12); xml += &format!("<c r=\"{at}\" s=\"{style}\"><f>{}</f></c>", esc(f)); }
                        else { xml += &text(c, r, t, 0); }
                    }
                    _ => {}
                }
            }
            xml += "</row>";
        }
        if s.total && r >= from && looks.iter().any(|l| matches!(l, Look::Money(_))) {
            let last = r; r += 1; xml += &format!("<row r=\"{r}\">");
            let first = looks.iter().position(|l| matches!(l, Look::Money(_))).unwrap(); if first > 0 { xml += &text(0, r, "Total", 4); }
            for (c, l) in looks.iter().enumerate() { if let Look::Money(m) = l { let n = col(c); xml += &format!("<c r=\"{n}{r}\" s=\"{}\"><f>SUM({n}{from}:{n}{last})</f><v>{}</v></c>", 6 + m * 2, sums[c]); widths[c] = widths[c].max(format!("{:.2}", sums[c]).len() + 5); } }
            xml += "</row>";
        }
        let cols: String = widths.iter().enumerate().map(|(c, w)| format!("<col min=\"{0}\" max=\"{0}\" width=\"{1}\" customWidth=\"1\"/>", c + 1, (*w).min(60))).collect();
        let pane = if s.head.is_empty() { "" } else { "<pane ySplit=\"1\" topLeftCell=\"A2\" activePane=\"bottomLeft\" state=\"frozen\"/>" };
        let filter = if s.head.is_empty() || s.rows.is_empty() { String::new() } else { format!("<autoFilter ref=\"A1:{}{}\"/>", col(s.head.len() - 1), s.rows.len() + 1) };
        parts.push((format!("xl/worksheets/sheet{}.xml", i + 1), format!("{X}<worksheet xmlns=\"{M}\"><sheetViews><sheetView workbookViewId=\"0\"{}>{pane}</sheetView></sheetViews><cols>{cols}</cols><sheetData>{xml}</sheetData>{filter}</worksheet>", if i == 0 { " tabSelected=\"1\"" } else { "" })));
    }
    let n = names.len();
    let formats: String = money.iter().enumerate().map(|(i, m)| { let q = if m.is_empty() { String::new() } else { format!("\"{}\"", m.replace('"', "")) }; format!("<numFmt numFmtId=\"{}\" formatCode=\"{}\"/>", 170 + i, esc(&format!("{q}#,##0.00;-{q}#,##0.00"))) }).collect();
    let xfs: String = (0..money.len()).map(|i| format!("<xf numFmtId=\"{0}\" fontId=\"0\" fillId=\"0\" borderId=\"0\" xfId=\"0\" applyNumberFormat=\"1\"/><xf numFmtId=\"{0}\" fontId=\"1\" fillId=\"0\" borderId=\"2\" xfId=\"0\" applyNumberFormat=\"1\" applyFont=\"1\" applyBorder=\"1\"/>", 170 + i)).collect();
    let line = |side: &str| format!("<border><left/><right/>{}{}<diagonal/></border>", if side == "top" { "<top style=\"thin\"><color rgb=\"FFBFBFC4\"/></top>" } else { "<top/>" }, if side == "bottom" { "<bottom style=\"thin\"><color rgb=\"FFBFBFC4\"/></bottom>" } else { "<bottom/>" });
    let mut files = vec![
        ("[Content_Types].xml".to_string(), format!("{X}<Types xmlns=\"http://schemas.openxmlformats.org/package/2006/content-types\"><Default Extension=\"rels\" ContentType=\"application/vnd.openxmlformats-package.relationships+xml\"/><Default Extension=\"xml\" ContentType=\"application/xml\"/><Override PartName=\"/xl/workbook.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml\"/><Override PartName=\"/xl/styles.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml\"/>{}</Types>", (1..=n).map(|i| format!("<Override PartName=\"/xl/worksheets/sheet{i}.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml\"/>")).collect::<String>())),
        ("_rels/.rels".into(), format!("{X}<Relationships xmlns=\"{P}\"><Relationship Id=\"rId1\" Type=\"{R}/officeDocument\" Target=\"xl/workbook.xml\"/></Relationships>")),
        ("xl/workbook.xml".into(), format!("{X}<workbook xmlns=\"{M}\" xmlns:r=\"{R}\"><sheets>{}</sheets><calcPr calcId=\"191029\" fullCalcOnLoad=\"1\"/></workbook>", names.iter().enumerate().map(|(i, n)| format!("<sheet name=\"{}\" sheetId=\"{1}\" r:id=\"rId{1}\"/>", esc(n), i + 1)).collect::<String>())),
        ("xl/_rels/workbook.xml.rels".into(), format!("{X}<Relationships xmlns=\"{P}\">{}<Relationship Id=\"rId{}\" Type=\"{R}/styles\" Target=\"styles.xml\"/></Relationships>", (1..=n).map(|i| format!("<Relationship Id=\"rId{i}\" Type=\"{R}/worksheet\" Target=\"worksheets/sheet{i}.xml\"/>")).collect::<String>(), n + 1)),
        ("xl/styles.xml".into(), format!("{X}<styleSheet xmlns=\"{M}\">{}<fonts count=\"2\"><font><sz val=\"12\"/><name val=\"Calibri\"/></font><font><b/><sz val=\"12\"/><name val=\"Calibri\"/></font></fonts><fills count=\"3\"><fill><patternFill patternType=\"none\"/></fill><fill><patternFill patternType=\"gray125\"/></fill><fill><patternFill patternType=\"solid\"><fgColor rgb=\"FFF2F2F4\"/></patternFill></fill></fills><borders count=\"3\"><border><left/><right/><top/><bottom/><diagonal/></border>{}{}</borders><cellStyleXfs count=\"1\"><xf numFmtId=\"0\" fontId=\"0\" fillId=\"0\" borderId=\"0\"/></cellStyleXfs><cellXfs count=\"{}\"><xf numFmtId=\"0\" fontId=\"0\" fillId=\"0\" borderId=\"0\" xfId=\"0\"/><xf numFmtId=\"0\" fontId=\"1\" fillId=\"2\" borderId=\"1\" xfId=\"0\" applyFont=\"1\" applyFill=\"1\" applyBorder=\"1\"/><xf numFmtId=\"14\" fontId=\"0\" fillId=\"0\" borderId=\"0\" xfId=\"0\" applyNumberFormat=\"1\"/><xf numFmtId=\"10\" fontId=\"0\" fillId=\"0\" borderId=\"0\" xfId=\"0\" applyNumberFormat=\"1\"/><xf numFmtId=\"0\" fontId=\"1\" fillId=\"0\" borderId=\"2\" xfId=\"0\" applyFont=\"1\" applyBorder=\"1\"/>{xfs}</cellXfs></styleSheet>", if money.is_empty() { String::new() } else { format!("<numFmts count=\"{}\">{formats}</numFmts>", money.len()) }, line("bottom"), line("top"), 5 + money.len() * 2)),
    ];
    files.extend(parts);
    zip(&files.iter().map(|(n, t)| (n.as_str(), t.as_bytes())).collect::<Vec<_>>())
}
const X: &str = "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>\n";
const M: &str = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const R: &str = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const P: &str = "http://schemas.openxmlformats.org/package/2006/relationships";
fn text(c: usize, r: usize, t: &str, style: usize) -> String { format!("<c r=\"{}{r}\" s=\"{style}\" t=\"inlineStr\"><is><t xml:space=\"preserve\">{}</t></is></c>", col(c), esc(&t.chars().take(32_000).collect::<String>())) }
/// Formulas that only count. None that starts a program or fetches something from outside.
fn safe(f: &str) -> bool { let u = f.to_uppercase(); !f.is_empty() && f.len() < 2000 && !["|", "WEBSERVICE", "HYPERLINK", "DDE", "CALL(", "EXEC(", "REGISTER", "IMPORT", "[", "INDIRECT", "RTD", "FILTERXML"].iter().any(|b| u.contains(b)) }

fn crc(b: &[u8]) -> u32 { !b.iter().fold(!0u32, |c, x| (0..8).fold(c ^ u32::from(*x), |c, _| if c & 1 == 1 { (c >> 1) ^ 0xEDB8_8320 } else { c >> 1 })) }
/// A zip whose files are stored as they are.
fn zip(files: &[(&str, &[u8])]) -> Vec<u8> {
    let (mut out, mut dir) = (Vec::new(), Vec::new());
    for (name, data) in files {
        let (at, mut h) = (out.len() as u32, Vec::new());
        for v in [20u16, 0x0800, 0, 0, 0x5A21] { h.extend(v.to_le_bytes()); } // version, names in UTF-8, stored, a fixed time and day
        for v in [crc(data), data.len() as u32, data.len() as u32] { h.extend(v.to_le_bytes()); }
        h.extend((name.len() as u16).to_le_bytes()); h.extend(0u16.to_le_bytes());
        out.extend(0x0403_4b50u32.to_le_bytes()); out.extend(&h); out.extend(name.as_bytes()); out.extend(*data);
        dir.extend(0x0201_4b50u32.to_le_bytes()); dir.extend(20u16.to_le_bytes()); dir.extend(&h); dir.extend([0u8; 10]); dir.extend(at.to_le_bytes()); dir.extend(name.as_bytes());
    }
    let (start, len, n) = (out.len() as u32, dir.len() as u32, files.len() as u16);
    out.extend(dir); out.extend(0x0605_4b50u32.to_le_bytes()); out.extend([0u8; 4]);
    out.extend(n.to_le_bytes()); out.extend(n.to_le_bytes()); out.extend(len.to_le_bytes()); out.extend(start.to_le_bytes()); out.extend(0u16.to_le_bytes());
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    #[test]
    fn columns_days_and_names() {
        assert_eq!([col(0), col(25), col(26), col(701), col(702)], ["A", "Z", "AA", "ZZ", "AAA"]);
        assert_eq!(day("1970-01-01"), Some(25_569)); assert_eq!(day("2026-01-05"), Some(46_027)); assert_eq!(day("2024-02-29"), Some(45_351));
        assert_eq!(day("5 Jan"), None); assert_eq!(day("2026-13-01"), None);
        assert_eq!(title("a/b", &[]), "a b"); assert_eq!(title("Costs", &["costs".into()]), "Costs 2");
        assert_eq!(crc(b"123456789"), 0xCBF4_3926);
    }
    #[test]
    fn formulas_only_count() {
        for f in ["SUM(A1:A3)", "B2*C2", "IF(A1>3,\"yes\",\"no\")"] { assert!(safe(f), "{f}"); }
        for f in ["cmd|' /C calc'!A0", "WEBSERVICE(\"http://x\")", "HYPERLINK(\"http://x\")", "[other.xlsx]A!A1", ""] { assert!(!safe(f), "{f}"); }
    }
    #[test]
    fn a_whole_file() {
        let b = xlsx(&[Sheet { name: "Trip".into(), head: vec!["Date".into(), "What".into(), "Cost".into()], looks: vec!["date".into(), "".into(), "€".into()], rows: vec![vec![json!("2026-01-05"), json!("Train & bus <1>"), json!(12.5)], vec![json!("2026-01-06"), json!("Café"), json!(7)]], total: true }, Sheet { name: "Trip".into(), rows: vec![vec![json!(1), json!("=A1*2")]], ..Default::default() }]);
        let s = String::from_utf8_lossy(&b);
        assert!(b.starts_with(b"PK\x03\x04")); assert!(s.contains("Train &amp; bus &lt;1&gt;")); assert!(s.contains("<f>SUM(C2:C3)</f><v>19.5</v>")); assert!(s.contains("name=\"Trip 2\"")); assert!(s.contains("<f>A1*2</f>")); assert!(s.contains("<v>46027</v>"));
        if let Ok(to) = std::env::var("ISLE_XLSX") { std::fs::write(to, &b).unwrap(); }
    }
}
