import SwiftUI
import WidgetKit

struct GregorianDateWidget: Widget {
    private let kind = "GregorianDateWidget"

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: CalendarTimelineProvider()) { entry in
            GregorianDateWidgetView(entry: entry)
        }
        .configurationDisplayName(Text("widget.gregorianDate.name"))
        .description(Text("widget.gregorianDate.description"))
        .supportedFamilies([.systemSmall])
    }
}

struct MixedDateWidget: Widget {
    private let kind = "MixedDateWidget"

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: CalendarTimelineProvider()) { entry in
            GregorianDateWidgetView(entry: entry, usesCompactBadiDate: true)
        }
        .configurationDisplayName(Text("widget.mixedDate.name"))
        .description(Text("widget.mixedDate.description"))
        .supportedFamilies([.systemSmall])
    }
}

private struct GregorianDateWidgetView: View {
    let entry: CalendarEntry
    var usesCompactBadiDate = false

    var body: some View {
        WidgetShell(entry: entry) { data, day in
            let displayEvent = day.events.first
            let monthName = data.monthName(day.month)
            let badiDate = usesCompactBadiDate
                ? WidgetFormat.compactBadiDate(monthName: monthName, day: day.day)
                : "\(day.day) \(monthName) \(day.year)"

            VStack(spacing: 2) {
                Text(verbatim: WidgetFormat.gregorian(entry.day, template: "LLLL y", locale: data.locale))
                    .font(.system(size: 14, weight: .semibold))
                    .lineLimit(1)
                    .minimumScaleFactor(0.7)
                    .widgetAccentable()

                Text(verbatim: WidgetFormat.gregorian(entry.day, template: "EEEE", locale: data.locale))
                    .font(.caption2.weight(.medium))
                    .foregroundStyle(.secondary)
                    .lineLimit(1)

                ZStack {
                    if let starColor = WidgetPalette.starColor(for: day) {
                        NineStar()
                            .fill(starColor.opacity(0.32))
                            .aspectRatio(1, contentMode: .fit)
                    }
                    Text(verbatim: WidgetFormat.gregorian(entry.day, template: "d", locale: data.locale))
                        .font(.system(size: 58, weight: .bold, design: .rounded))
                        .lineLimit(1)
                        .minimumScaleFactor(0.5)
                }
                .frame(maxHeight: .infinity)

                if let event = displayEvent {
                    let hiddenEvents = (day.more ?? 0) + max(day.events.count - 1, 0)
                    let title = hiddenEvents > 0 ? "\(event.title) +\(hiddenEvents)" : event.title
                    HStack(spacing: 2) {
                        if event.isReminder == true {
                            Image(systemName: event.isCompleted == true ? "checkmark" : "square")
                                .accessibilityLabel(Text(event.isCompleted == true ? "widget.reminder.completed" : "widget.reminder.pending"))
                        }
                        Text(verbatim: title)
                            .lineLimit(1)
                    }
                    .font(.caption2.weight(.semibold))
                    .foregroundStyle(WidgetPalette.color(for: event))
                }

                Text(verbatim: badiDate)
                    .font(.caption)
                    .foregroundStyle(.secondary)
                    .lineLimit(1)
            }
            .accessibilityElement(children: .combine)
        }
    }
}