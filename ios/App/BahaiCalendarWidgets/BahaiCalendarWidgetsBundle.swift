import WidgetKit
import SwiftUI

@main
struct BahaiCalendarWidgetsBundle: WidgetBundle {
    var body: some Widget {
        BadiDateWidget()
        GregorianDateWidget()
        MixedDateWidget()
        BadiMonthWidget()
        GregorianMonthWidget()
        MixedMonthWidget()
        FourWeeksWidget(mode: .gregorian)
        FourWeeksWidget(mode: .badi)
        FourWeeksWidget(mode: .mixed)
        FullMonthWidget(mode: .gregorian)
        FullMonthWidget(mode: .badi)
        FullMonthWidget(mode: .mixed)
    }
}
