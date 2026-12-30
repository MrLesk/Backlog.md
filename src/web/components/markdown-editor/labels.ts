import type { LocaleCode } from "../../i18n";
import type { BlockStyleKey } from "./commands";

export interface EditorToolbarLabels {
	styles: Readonly<Record<BlockStyleKey, string>>;
	undo: string;
	redo: string;
	textStyle: string;
	bold: string;
	italic: string;
	strikethrough: string;
	inlineCode: string;
	bulletList: string;
	numberedList: string;
	checklist: string;
	quote: string;
	outdent: string;
	indent: string;
	insertLink: string;
	linkText: string;
	linkUrl: string;
	insert: string;
	linkRecord: string;
	filterRecords: string;
	noMatchingRecords: string;
	insertTable: string;
	tableSize: (cols: number, rows: number) => string;
	insertCallout: string;
	insertCodeBlock: string;
	divider: string;
	footerAttachHint: string;
	openInPanel: string;
	openInNewTab: string;
	backTo: (target: string) => string;
}

const EN_LABELS: EditorToolbarLabels = {
	styles: {
		p: "Normal text",
		h1: "Heading 1",
		h2: "Heading 2",
		h3: "Heading 3",
		h4: "Heading 4",
		h5: "Heading 5",
		h6: "Small / Caption",
	},
	undo: "Undo",
	redo: "Redo",
	textStyle: "Text style",
	bold: "Bold",
	italic: "Italic",
	strikethrough: "Strikethrough",
	inlineCode: "Inline code",
	bulletList: "Bulleted list",
	numberedList: "Numbered list",
	checklist: "Checklist",
	quote: "Quote",
	outdent: "Outdent",
	indent: "Indent",
	insertLink: "Insert link",
	linkText: "Display text",
	linkUrl: "https://...",
	insert: "Insert",
	linkRecord: "Link task, document, or decision",
	filterRecords: "Filter tasks, docs, decisions...",
	noMatchingRecords: "No matching records",
	insertTable: "Insert table",
	tableSize: (cols, rows) => `${cols} x ${rows} Table`,
	insertCallout: "Insert callout",
	insertCodeBlock: "Insert code block or diagram",
	divider: "Horizontal divider",
	footerAttachHint: "Paste, drop, or click to attach images and PDFs",
	openInPanel: "Open in side panel",
	openInNewTab: "Open in new tab",
	backTo: (target) => `Back to ${target}`,
};

const LOCALE_OVERRIDES: Partial<Record<LocaleCode, Partial<EditorToolbarLabels>>> = {
	de: {
		styles: {
			p: "Normaler Text",
			h1: "Ueberschrift 1",
			h2: "Ueberschrift 2",
			h3: "Ueberschrift 3",
			h4: "Ueberschrift 4",
			h5: "Ueberschrift 5",
			h6: "Klein / Notiz",
		},
		undo: "Rueckgaengig",
		redo: "Wiederholen",
		insert: "Einfuegen",
		openInPanel: "Im Seitenpanel oeffnen",
		openInNewTab: "In neuem Tab oeffnen",
		backTo: (target) => `Zurueck zu ${target}`,
	},
	es: {
		styles: {
			p: "Texto normal",
			h1: "Encabezado 1",
			h2: "Encabezado 2",
			h3: "Encabezado 3",
			h4: "Encabezado 4",
			h5: "Encabezado 5",
			h6: "Pequeno / Leyenda",
		},
		undo: "Deshacer",
		redo: "Rehacer",
		insert: "Insertar",
		openInPanel: "Abrir en panel lateral",
		openInNewTab: "Abrir en nueva pestana",
		backTo: (target) => `Volver a ${target}`,
	},
	fr: {
		styles: {
			p: "Texte normal",
			h1: "Titre 1",
			h2: "Titre 2",
			h3: "Titre 3",
			h4: "Titre 4",
			h5: "Titre 5",
			h6: "Petit / Legende",
		},
		undo: "Annuler",
		redo: "Retablir",
		insert: "Inserer",
		openInPanel: "Ouvrir dans le panneau",
		openInNewTab: "Ouvrir dans un nouvel onglet",
		backTo: (target) => `Retour a ${target}`,
	},
	it: {
		styles: {
			p: "Testo normale",
			h1: "Titolo 1",
			h2: "Titolo 2",
			h3: "Titolo 3",
			h4: "Titolo 4",
			h5: "Titolo 5",
			h6: "Piccolo / Didascalia",
		},
		undo: "Annulla",
		redo: "Ripeti",
		insert: "Inserisci",
		openInPanel: "Apri nel pannello",
		openInNewTab: "Apri in nuova scheda",
		backTo: (target) => `Torna a ${target}`,
	},
	ja: {
		styles: {
			p: "標準テキスト",
			h1: "見出し 1",
			h2: "見出し 2",
			h3: "見出し 3",
			h4: "見出し 4",
			h5: "見出し 5",
			h6: "キャプション",
		},
		undo: "元に戻す",
		redo: "やり直す",
		insert: "挿入",
		openInPanel: "サイドパネルで開く",
		openInNewTab: "新しいタブで開く",
		backTo: (target) => `${target} に戻る`,
	},
	ko: {
		styles: {
			p: "일반 텍스트",
			h1: "제목 1",
			h2: "제목 2",
			h3: "제목 3",
			h4: "제목 4",
			h5: "제목 5",
			h6: "작은 텍스트",
		},
		undo: "실행 취소",
		redo: "다시 실행",
		insert: "삽입",
		openInPanel: "사이드 패널에서 열기",
		openInNewTab: "새 탭에서 열기",
		backTo: (target) => `${target}(으)로 돌아가기`,
	},
	"pt-BR": {
		styles: {
			p: "Texto normal",
			h1: "Titulo 1",
			h2: "Titulo 2",
			h3: "Titulo 3",
			h4: "Titulo 4",
			h5: "Titulo 5",
			h6: "Pequeno / Legenda",
		},
		undo: "Desfazer",
		redo: "Refazer",
		insert: "Inserir",
		openInPanel: "Abrir no painel lateral",
		openInNewTab: "Abrir em nova aba",
		backTo: (target) => `Voltar para ${target}`,
	},
	"zh-CN": {
		styles: {
			p: "正文",
			h1: "标题 1",
			h2: "标题 2",
			h3: "标题 3",
			h4: "标题 4",
			h5: "标题 5",
			h6: "小字 / 注释",
		},
		undo: "撤销",
		redo: "重做",
		insert: "插入",
		openInPanel: "在侧边栏打开",
		openInNewTab: "在新标签页打开",
		backTo: (target) => `返回 ${target}`,
	},
	tr: {
		styles: {
			p: "Normal metin",
			h1: "Başlık 1",
			h2: "Başlık 2",
			h3: "Başlık 3",
			h4: "Başlık 4",
			h5: "Başlık 5",
			h6: "Küçük / Açıklama",
		},
		undo: "Geri al",
		redo: "Yinele",
		textStyle: "Metin stili",
		bold: "Kalın",
		italic: "İtalik",
		strikethrough: "Üstü çizili",
		inlineCode: "Satır içi kod",
		bulletList: "Madde işaretli liste",
		numberedList: "Numaralı liste",
		checklist: "Kontrol listesi",
		quote: "Alıntı",
		outdent: "Girintiyi azalt",
		indent: "Girintiyi artır",
		insertLink: "Bağlantı ekle",
		linkText: "Bağlantı metni",
		linkUrl: "Bağlantı URL'si",
		insert: "Ekle",
		linkRecord: "Kayda bağla",
		filterRecords: "Kayıtları filtrele",
		noMatchingRecords: "Eşleşen kayıt yok",
		insertTable: "Tablo ekle",
		tableSize: (cols, rows) => `${cols} × ${rows} tablo`,
		insertCallout: "Bilgi kutusu ekle",
		insertCodeBlock: "Kod bloğu veya diyagram ekle",
		divider: "Yatay ayırıcı",
		footerAttachHint: "Görsel ve PDF eklemek için yapıştırın, bırakın veya tıklayın",
		openInPanel: "Yan panelde aç",
		openInNewTab: "Yeni sekmede aç",
		backTo: (target) => `Geri dön: ${target}`,
	},
};

export function getEditorToolbarLabels(locale: LocaleCode): EditorToolbarLabels {
	const override = LOCALE_OVERRIDES[locale];
	return override ? { ...EN_LABELS, ...override } : EN_LABELS;
}
