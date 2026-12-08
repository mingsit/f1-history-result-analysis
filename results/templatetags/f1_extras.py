from django import template

register = template.Library()


@register.filter
def num(value, decimals=2):
    """Format a number with thousands separators and no trailing zeros."""
    if value is None:
        return '—'
    try:
        number = float(value)
        places = int(decimals)
    except (TypeError, ValueError):
        return value
    if abs(number - round(number)) < 1e-9:
        return f'{int(round(number)):,}'
    text = f'{number:,.{places}f}'
    return text.rstrip('0').rstrip('.')


@register.filter
def duration(seconds):
    """Format a winner's race time, rounded to the nearest second."""
    if seconds is None or seconds == '':
        return '—'
    try:
        total = int(round(float(seconds)))
    except (TypeError, ValueError):
        return '—'
    hours = total // 3600
    minutes = (total % 3600) // 60
    secs = total % 60
    if hours:
        return f'{hours}:{minutes:02d}:{secs:02d}'
    return f'{minutes}:{secs:02d}'


@register.filter
def gap(seconds):
    """Format a gap to the winner."""
    if seconds is None or seconds == '':
        return '—'
    try:
        total = float(seconds)
    except (TypeError, ValueError):
        return '—'
    minutes = int(total // 60)
    secs = total % 60
    if minutes:
        return f'+{minutes}:{secs:06.3f}'
    return f'+{total:.3f}'


@register.filter
def year_ranges(years):
    """Compress a list of years into ranges, e.g. 2001, 2003–2018, 2021–2026."""
    if not years:
        return '—'
    values = sorted({int(year) for year in years if year is not None})
    if not values:
        return '—'
    parts = []
    start = previous = values[0]
    for year in values[1:]:
        if year == previous + 1:
            previous = year
            continue
        parts.append(str(start) if start == previous else f'{start}–{previous}')
        start = previous = year
    parts.append(str(start) if start == previous else f'{start}–{previous}')
    return ', '.join(parts)


@register.filter
def initials(name):
    if not name:
        return '?'
    parts = [part for part in str(name).split() if part]
    return ''.join(part[0] for part in parts[:3]).upper()
