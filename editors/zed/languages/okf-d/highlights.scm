; okf-d syntax highlighting (@playcode/okf-lint)

(comment) @comment

; section: / id: / nav: / legend: / edges:
(key_name) @keyword
; row: rowT: grid2: ranks: panel:  and the cluster/table/inst/note keywords
(layout_name) @keyword
(cluster_kw) @keyword
(table_kw) @keyword
(inst_kw) @keyword
(text_kind) @keyword
(spacer) @keyword

; ids are the things edges reference - make them stand out
(node id: (identifier) @variable)
(table_decl id: (identifier) @variable)
(inst_decl id: (identifier) @variable)
(edge from: (identifier) @variable)
(edge to: (identifier) @variable)

; arrows and side hints are the structure of the diagram
(arrow) @operator
(sides) @attribute

; a role in [brackets] is semantic colour
(role) @constant
(flag) @property
"[" @punctuation.bracket
"]" @punctuation.bracket

; content
(string) @string
(paren) @string.special
(value) @string
(rest) @string
(gap) @number
