"""Small text helpers shared by the importer and the UI."""
import unicodedata


def normalize_text(value):
    """Lower-case, accent-free text used for forgiving driver searches."""
    if value is None:
        return ''
    decomposed = unicodedata.normalize('NFKD', str(value))
    stripped = ''.join(char for char in decomposed if not unicodedata.combining(char))
    replacements = {
        'ø': 'o', 'Ø': 'o', 'æ': 'ae', 'Æ': 'ae', 'ß': 'ss', 'ł': 'l', 'Ł': 'l',
    }
    return ''.join(replacements.get(char, char) for char in stripped).casefold().strip()
