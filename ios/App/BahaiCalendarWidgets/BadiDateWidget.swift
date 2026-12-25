import SwiftUI
import WidgetKit

struct BadiDateWidget: Widget {
    private let kind = "BadiDateWidget"

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: CalendarTimelineProvider()) { entry in
            BadiDateWidgetView(entry: entry)
        }
        .configurationDisplayName(Text("widget.date.name"))
        .description(Text("widget.date.description"))
        .supportedFamilies([.systemSmall])
    }
}

private struct BadiDateWidgetView: View {
    let entry: CalendarEntry

    var body: some View {
        WidgetShell(entry: entry) { data, day in
            let displayEvent = day.events.first

            VStack(spacing: 2) {
                Text(WidgetFormat.badiMonthTitle(name: data.monthName(day.month), meaning: data.monthMeaning(day.month)))
                    .font(.system(size: 14, weight: .semibold))
                    .lineLimit(1)
                    .minimumScaleFactor(0.5)
                    .allowsTightening(true)
                    .widgetAccentable()
                Text(verbatim: data.badiWeekday(for: entry.day))
                    .font(.caption2.weight(.medium))
                    .foregroundStyle(.secondary)
                .lineLimit(1)

                ZStack {
                    NineStar()
                        .fill((WidgetPalette.starColor(for: day) ?? WidgetPalette.accent).opacity(displayEvent != nil ? 0.32 : 0.16))
                        .aspectRatio(1, contentMode: .fit)
                    Text(verbatim: String(day.day))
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

                Text(verbatim: WidgetFormat.gregorian(entry.day, template: "EEEdMMM", locale: data.locale))
                    .font(.caption)
                    .foregroundStyle(.secondary)
                    .lineLimit(1)
            }
            .accessibilityElement(children: .combine)
        }
    }
}
