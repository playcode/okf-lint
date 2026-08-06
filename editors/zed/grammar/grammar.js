/**
 * tree-sitter grammar for the okf-d diagram DSL (@playcode/okf-lint).
 *
 * Line-oriented and deliberately permissive: its only job is to give editors
 * enough structure to colour a block, so it never rejects a file - unknown
 * lines fall through to `text_line`, because a half-typed diagram must still
 * highlight while you type it. Values are merged into `: value` tokens to keep
 * the lexer unambiguous (prose may contain arrows, colons, brackets, quotes).
 */
module.exports = grammar({
  name: "okf_d",

  extras: ($) => [/[ \t]+/],

  rules: {
    source_file: ($) => repeat(choice($._line, $._nl)),

    _nl: ($) => token(/\r?\n/),

    _line: ($) =>
      choice(
        $.comment,
        $.container,
        $.cluster,
        $.spacer,
        $.edge,
        $.section_key,
        $.text_node,
        $.table_decl,
        $.inst_decl,
        $.field,
        $.node,
        $.text_line,
      ),

    comment: ($) => token(seq("#", /[^\n]*/)),

    // `: value` merged - the value may contain anything but a newline
    value: ($) => token(seq(":", /[ \t]*/, /[^\s\n][^\n]*/)),

    // row:  rowT:  grid2:  panel:  rowT(110):
    container: ($) => prec(20, seq(field("layout", $.layout_name), optional($.gap), ":")),
    layout_name: ($) =>
      token(
        prec(
          20,
          choice(
            "row",
            "rowT",
            "rowS",
            "rowW",
            "col",
            "colS",
            "stack",
            "grid2",
            "ranks",
            "rankrow",
            "panel",
          ),
        ),
      ),
    gap: ($) => token(seq("(", /\d+/, ")")),

    // cluster "Heading" (subtitle) layout:
    cluster: ($) =>
      prec(
        19,
        seq(
          $.cluster_kw,
          field("heading", $.string),
          optional(field("subtitle", $.paren)),
          optional(field("layout", choice($.identifier, $.layout_name))),
          ":",
        ),
      ),
    cluster_kw: ($) => token(prec(19, "cluster")),
    string: ($) => token(seq('"', /[^"\n]*/, '"')),
    paren: ($) => token(seq("(", /[^\n]*/, ")")),

    spacer: ($) => token(prec(18, "spacer")),

    // a -> b   a -teal-> b   a -.-> b   a <-> b   (+ @sides, : label)
    edge: ($) =>
      prec(
        17,
        seq(
          field("from", $.identifier),
          field("arrow", $.arrow),
          field("to", $.identifier),
          optional(field("sides", $.sides)),
          optional(field("label", $.value)),
        ),
      ),
    arrow: ($) => token(prec(17, /<?-(\.|[a-z]+)?->/)),
    sides: ($) => token(/@[lrtb.][lrtb.]?/),

    // section: / id: / nav: / legend: / edges:
    section_key: ($) => prec(16, seq(field("key", $.key_name), choice($.value, ":"))),
    key_name: ($) =>
      token(prec(16, choice("section", "id", "nav", "legend", "edges"))),

    // note: / warn: / sub:
    text_node: ($) => prec(15, seq(field("kind", $.text_kind), $.value)),
    text_kind: ($) => token(prec(15, choice("note", "warn", "sub"))),

    table_decl: ($) =>
      prec(14, seq($.table_kw, field("id", $.identifier), optional($.attrs), $.value)),
    inst_decl: ($) =>
      prec(14, seq($.inst_kw, field("id", $.identifier), optional($.attrs), $.value)),
    table_kw: ($) => token(prec(14, "table")),
    inst_kw: ($) => token(prec(14, "inst")),

    // "- text" anonymous table field
    field: ($) => prec(13, seq("-", field("text", $.rest))),

    // id[role flags]: Name | line | line
    node: ($) => prec(12, seq(field("id", $.identifier), optional($.attrs), $.value)),

    attrs: ($) => seq("[", repeat(choice($.role, $.flag)), "]"),
    role: ($) =>
      token(
        prec(3, choice("purple", "teal", "amber", "green", "red", "blue", "yellow", "gray")),
      ),
    flag: ($) => token(prec(2, /[A-Za-z_][\w=,.-]*/)),

    identifier: ($) => token(prec(1, /[A-Za-z_][\w-]*/)),
    rest: ($) => token(prec(-1, /[^\n]+/)),
    text_line: ($) => prec(-2, $.rest),
  },
});
