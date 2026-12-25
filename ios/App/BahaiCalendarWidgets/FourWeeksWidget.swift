import SwiftUI
import WidgetKit
import UIKit

struct FourWeeksWidget: Widget {
    let mode: LargeCalendarMode

    init() { mode = .mixed }

    init(mode: LargeCalendarMode) { self.mode = mode }

    private var kind: String {
        switch mode {
        case .gregorian: "GregorianFourWeeksWidget"
        case .badi: "BadiFourWeeksWidget"
        case .mixed: "MixedFourWeeksWidget"
        }
    }

    private var name: LocalizedStringKey {
        switch mode {
        case .gregorian: "widget.gregorianFourWeeks.name"
        case .badi: "widget.badiFourWeeks.name"
        case .mixed: "widget.fourWeeks.name"
        }
    }

    private var description: LocalizedStringKey {
        switch mode {
        case .gregorian: "widget.gregorianFourWeeks.description"
        case .badi: "widget.badiFourWeeks.description"
        case .mixed: "widget.fourWeeks.description"
        }
    }

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: CalendarTimelineProvider()) { entry in
            FourWeeksWidgetView(entry: entry, mode: mode)
        }
        .configurationDisplayName(Text(name))
        .description(Text(description))
        .supportedFamilies([.systemLarge])
        .contentMarginsDisabled()
    }
}

private struct FourWeeksWidgetView: View {
    let entry: CalendarEntry
    let mode: LargeCalendarMode

    var body: some View {
        WidgetShell(entry: entry) { data, day in
            let calendar = Calendar.widgetGregorian
            let start = calendar.date(byAdding: .day, value: -data.column(for: entry.day), to: entry.day) ?? entry.day

            VStack(spacing: 6) {
                Group {
                    switch mode {
                    case .gregorian:
                        Text(verbatim: WidgetFormat.gregorian(entry.day, template: "LLLLy", locale: data.locale))
                    case .badi:
                        Text(verbatim: "\(data.monthName(day.month)) \(day.year)")
                            .foregroundStyle(WidgetPalette.accent)
                            .widgetAccentable()
                    case .mixed:
                        HStack(spacing: 5) {
                            Text(verbatim: WidgetFormat.gregorian(entry.day, template: "LLLLy", locale: data.locale))
                                .foregroundStyle(.primary)
                            Text(verbatim: "·")
                                .foregroundStyle(.secondary)
                            Text(verbatim: "\(data.monthName(day.month)) \(day.year)")
                                .foregroundStyle(WidgetPalette.accent)
                                .widgetAccentable()
                        }
                    }
                }
                .font(.system(size: 14, weight: .semibold))
                .lineLimit(1)
                .minimumScaleFactor(0.7)
                .frame(maxWidth: .infinity)

                WeekdayHeader(initials: data.weekdayInitials, fontSize: 10)

                GeometryReader { geometry in
                    let cellWidth = geometry.size.width / 7
                    let cellHeight = geometry.size.height / 4

                    VStack(spacing: 0) {
                        ForEach(0..<4, id: \.self) { week in
                            let weekDates = (0..<7).map { col -> Date in
                                let offset = (week * 7) + col
                                return calendar.date(byAdding: .day, value: offset, to: start) ?? start
                            }
                            let weekDays = weekDates.map { data.day(for: $0) }

                            ZStack(alignment: .topLeading) {
                                HStack(spacing: 0) {
                                    ForEach(0..<7, id: \.self) { col in
                                        FourWeeksDayCell(
                                            date: weekDates[col],
                                            day: weekDays[col],
                                            isToday: calendar.isDate(weekDates[col], inSameDayAs: entry.day),
                                            locale: data.locale,
                                            column: col,
                                            isRTL: data.snapshot.rtl,
                                            badiDateText: mode == .mixed ? weekDays[col].map {
                                                WidgetFormat.compactBadiDate(
                                                    monthName: data.monthName($0.month),
                                                    day: $0.day
                                                )
                                            } : nil,
                                            mode: mode
                                        )
                                        .frame(width: cellWidth, height: cellHeight)
                                        .clipped()
                                        .overlay(alignment: .leading) {
                                            if col > 0 {
                                                Rectangle()
                                                    .fill(WidgetPalette.separator)
                                                    .frame(width: 0.5)
                                            }
                                        }
                                    }
                                }

                                WeekSpanOverlay(
                                    segments: weekSpanSegments(weekDays: weekDays, eventLimit: 3),
                                    isRTL: data.snapshot.rtl,
                                    mode: mode
                                )
                            }
                            .overlay(alignment: .top) {
                                Rectangle()
                                    .fill(WidgetPalette.separator)
                                    .frame(height: 0.5)
                            }
                        }
                    }
                }
                .frame(maxHeight: .infinity)
            }
            .padding(.top, 10)
        }
    }
}

enum LargeCalendarMode {
    case gregorian
    case badi
    case mixed
}

struct EventLaneMetrics {
    let firstLaneY: CGFloat
    let laneHeight: CGFloat
    let laneSpacing: CGFloat
}

struct WeekSpanSegment: Identifiable {
    let id: String
    let lane: Int
    let startColumn: Int
    let endColumn: Int
    let event: WidgetSnapshot.Event
}

func isWeekSpanEvent(_ event: WidgetSnapshot.Event) -> Bool {
    guard event.kind == "personal", let spanId = event.spanId else { return false }
    return !spanId.isEmpty
}

func eventLaneMetrics(for mode: LargeCalendarMode) -> EventLaneMetrics {
    if mode == .mixed {
        return EventLaneMetrics(firstLaneY: 18, laneHeight: 13, laneSpacing: 2)
    }
    return EventLaneMetrics(firstLaneY: 14, laneHeight: 11, laneSpacing: 0)
}

func weekSpanSegments(weekDays: [WidgetSnapshot.Day?], eventLimit: Int) -> [WeekSpanSegment] {
    var grouped: [String: WeekSpanSegment] = [:]

    for (column, day) in weekDays.enumerated() {
        guard let events = day?.events else { continue }
        for (index, event) in events.enumerated() {
            guard isWeekSpanEvent(event) else { continue }
            let lane = event.lane ?? index
            guard lane >= 0 && lane < eventLimit else { continue }
            let spanId = event.spanId ?? ""
            let key = "\(spanId)#\(lane)"

            if var existing = grouped[key] {
                let preferredEvent = existing.event.continuesFromPreviousDay == true && event.continuesFromPreviousDay != true
                    ? event
                    : existing.event
                existing = WeekSpanSegment(
                    id: existing.id,
                    lane: existing.lane,
                    startColumn: min(existing.startColumn, column),
                    endColumn: max(existing.endColumn, column),
                    event: preferredEvent
                )
                grouped[key] = existing
            } else {
                grouped[key] = WeekSpanSegment(
                    id: key,
                    lane: lane,
                    startColumn: column,
                    endColumn: column,
                    event: event
                )
            }
        }
    }

    return grouped.values.sorted {
        if $0.lane != $1.lane { return $0.lane < $1.lane }
        return $0.startColumn < $1.startColumn
    }
}

struct WeekSpanOverlay: View {
    @Environment(\.widgetRenderingMode) private var renderingMode
    let segments: [WeekSpanSegment]
    let isRTL: Bool
    let mode: LargeCalendarMode

    var body: some View {
        GeometryReader { geometry in
            let metrics = eventLaneMetrics(for: mode)
            let cellWidth = geometry.size.width / 7

            ZStack(alignment: .topLeading) {
                ForEach(segments) { segment in
                    let physicalStartColumn = isRTL ? 6 - segment.endColumn : segment.startColumn
                    let physicalEndColumn = isRTL ? 6 - segment.startColumn : segment.endColumn
                    let startX = CGFloat(physicalStartColumn) * cellWidth
                    let barWidth = CGFloat(physicalEndColumn - physicalStartColumn + 1) * cellWidth
                    let y = metrics.firstLaneY + CGFloat(segment.lane) * (metrics.laneHeight + metrics.laneSpacing)
                    let color = WidgetPalette.color(for: segment.event)
                    let filled = segment.event.usesFilledBackground
                    let foreground = renderingMode == .fullColor ? color : Color.primary
                    let tint = renderingMode == .fullColor
                        ? color.opacity(0.2)
                        : Color.primary.opacity(0.12)
                    let titleAlignment: Alignment = isRTL ? .trailing : .leading
                    let textAlignment: TextAlignment = isRTL ? .trailing : .leading

                    ZStack(alignment: titleAlignment) {
                        if filled {
                            RoundedRectangle(cornerRadius: 3, style: .continuous)
                                .fill(tint)
                        }

                        HStack(spacing: 2) {
                            if segment.event.isReminder == true {
                                Image(systemName: segment.event.isCompleted == true ? "checkmark" : "square")
                                    .font(.system(size: 8, weight: .semibold))
                            }
                            Text(verbatim: segment.event.title)
                                .lineLimit(1)
                                .multilineTextAlignment(textAlignment)
                        }
                        .font(.system(size: 9, weight: .medium))
                        .foregroundStyle(foreground)
                        .padding(.horizontal, 4)
                        .frame(maxWidth: .infinity, alignment: titleAlignment)
                        .widgetAccentable()

                        if filled {
                            Rectangle()
                                .fill(foreground)
                                .frame(width: 2)
                                .frame(maxWidth: .infinity, alignment: isRTL ? .trailing : .leading)
                        }
                    }
                    .frame(width: max(barWidth - 2, 0), height: metrics.laneHeight)
                    .position(x: startX + (barWidth / 2), y: y + (metrics.laneHeight / 2))
                }
            }
        }
        .allowsHitTesting(false)
    }
}

struct FourWeeksDayCell: View {
    let date: Date
    let day: WidgetSnapshot.Day?
    let isToday: Bool
    let locale: Locale
    let column: Int
    let isRTL: Bool
    var badiDateText: String? = nil
    var mode: LargeCalendarMode = .mixed
    var eventLimit = 3

    var body: some View {
        let allEntries: [(Int, WidgetSnapshot.Event)] = (day?.events ?? []).enumerated().map { index, event in
            (event.lane ?? index, event)
        }
        let entries: [(Int, WidgetSnapshot.Event)] = (day?.events ?? []).enumerated().compactMap { index, event in
            guard !isWeekSpanEvent(event) else { return nil }
            return (event.lane ?? index, event)
        }
        let eventsByLane = Dictionary(entries, uniquingKeysWith: { first, _ in first })
        let more = (day?.more ?? 0) + allEntries.filter { $0.0 >= eventLimit }.count
        let eventHeight: CGFloat = mode == .mixed ? 13 : 11
        let gregorianText: String = {
            let dayNumber = Calendar.widgetGregorian.component(.day, from: date)
            if dayNumber == 1 && mode == .mixed {
                return WidgetFormat.gregorian(date, template: "MMMd", locale: locale)
            }
            return String(dayNumber)
        }()

        VStack(alignment: .leading, spacing: mode == .mixed ? 2 : 0) {
            HStack(alignment: .top, spacing: 2) {
                ZStack {
                    if let color = WidgetPalette.starColor(for: day) {
                        NineStar()
                            .fill(color.opacity(0.45))
                            .frame(width: 13, height: 13)
                    }
                    if mode == .mixed, let badiText = badiDateText ?? day.map({ String($0.day) }) {
                        Text(verbatim: badiText)
                            .font(.system(size: 9, weight: .semibold, design: .rounded))
                            .foregroundStyle(WidgetPalette.accent)
                            .lineLimit(1)
                            .minimumScaleFactor(0.55)
                    }
                }

                if more > 0 {
                    Text(verbatim: "+\(more)")
                        .font(.system(size: 7, weight: .semibold))
                        .foregroundStyle(.secondary)
                        .lineLimit(1)
                }

                Spacer(minLength: 0)

                if isToday {
                    Text(verbatim: mode == .badi ? String(day?.day ?? 0) : gregorianText)
                        .font(.system(size: 11, weight: .semibold, design: .rounded))
                        .lineLimit(1)
                        .minimumScaleFactor(0.7)
                        .padding(.horizontal, 4)
                        .todayBadge(Capsule())
                } else {
                    Text(verbatim: mode == .badi ? String(day?.day ?? 0) : gregorianText)
                        .font(.system(size: 11, weight: .regular, design: .rounded))
                        .lineLimit(1)
                        .minimumScaleFactor(0.7)
                        .foregroundStyle(.primary)
                }
            }
            .padding(.horizontal, mode == .mixed ? 1.5 : 1)

            ForEach(0..<eventLimit, id: \.self) { lane in
                if let event = eventsByLane[lane] {
                    EventChip(
                        event: event,
                        compact: mode != .mixed,
                        showColorBar: mode == .mixed,
                        connectsLeft: false,
                        connectsRight: false,
                        showsTitle: true,
                        startsFromTrailing: isRTL
                    )
                    .frame(height: eventHeight)
                } else {
                    Color.clear
                        .frame(height: eventHeight)
                }
            }

            Spacer(minLength: 0)
        }
        .padding(.vertical, mode == .mixed ? 3 : 1)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .background {
            if WidgetPalette.isWeekend(date) {
                WidgetWeekendShade()
            }
        }
        .overlay {
            if isToday {
                RoundedRectangle(cornerRadius: 5, style: .continuous)
                    .strokeBorder(Color.primary.opacity(0.7), lineWidth: 1.2)
            }
        }
        .clipped()
        .accessibilityElement(children: .combine)
    }
}

private struct EventChip: View {
    @Environment(\.widgetRenderingMode) private var renderingMode
    let event: WidgetSnapshot.Event
    var compact = false
    var showColorBar = true
    var connectsLeft = false
    var connectsRight = false
    var showsTitle = true
    var startsFromTrailing = false

    var body: some View {
        let color = WidgetPalette.color(for: event)
        let filled = event.usesFilledBackground
        let foreground = renderingMode == .fullColor ? color : Color.primary
        let tint = renderingMode == .fullColor
            ? color.opacity(0.2)
            : Color.primary.opacity(0.12)

        HStack(spacing: 2) {
            if showsTitle {
                if event.isReminder == true {
                    Image(systemName: event.isCompleted == true ? "checkmark" : "square")
                        .font(.system(size: 8, weight: .semibold))
                        .accessibilityLabel(Text(event.isCompleted == true ? "widget.reminder.completed" : "widget.reminder.pending"))
                }
                GeometryReader { geometry in
                    Text(verbatim: event.title)
                        .fixedSize(horizontal: true, vertical: false)
                        .frame(width: geometry.size.width, height: geometry.size.height, alignment: .leading)
                        .clipped()
                }
                .frame(height: 11)
            } else {
                Spacer(minLength: 0)
            }
        }
        .font(.system(size: 9, weight: .medium))
        .foregroundStyle(foreground)
        .frame(maxWidth: .infinity, alignment: .leading)
        .widgetAccentable()
        .padding(.leading, filled && showColorBar ? 3.5 : 1)
        .padding(.trailing, 1)
        .padding(.vertical, compact ? 0 : 1)
        .background {
            if filled {
                EventChipBackground(
                    connectsLeft: connectsLeft,
                    connectsRight: connectsRight
                )
                .fill(tint)
            }
        }
        .overlay(alignment: startsFromTrailing ? .trailing : .leading) {
            if filled && showColorBar && showsTitle {
                Rectangle()
                    .fill(foreground)
                    .frame(width: 2)
            }
        }
        .environment(\.layoutDirection, .leftToRight)
    }
}

private struct EventChipBackground: Shape {
    let connectsLeft: Bool
    let connectsRight: Bool

    func path(in rect: CGRect) -> Path {
        var corners: UIRectCorner = []
        if !connectsLeft {
            corners.insert(.topLeft)
            corners.insert(.bottomLeft)
        }
        if !connectsRight {
            corners.insert(.topRight)
            corners.insert(.bottomRight)
        }
        if corners.isEmpty {
            return Path(CGRect(origin: .zero, size: rect.size))
        }
        let rounded = UIBezierPath(
            roundedRect: rect,
            byRoundingCorners: corners,
            cornerRadii: CGSize(width: 3, height: 3)
        )
        return Path(rounded.cgPath)
    }
}
