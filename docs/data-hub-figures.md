# Data Hub figures

The plugin has one dataset for each of the 18 Data Hub figures. Each file in
`samples/` holds real numbers that were read from the source.

## Update a figure

1. Run `npm run new-release -- <dataset>`. It writes `releases/<dataset>.json` for
   the next month or year, from the last release or from the sample. The older
   dates move forward. Everything that you must fill in is `null`. For voter
   registration, change the last release by hand.
2. Read the numbers from the source and fill in each `null`. Then read
   `methodNote`, `source` and the older points again, because the source can change
   them. If the source gives the date of its next release, add it as
   `nextReleaseOn`. Readers see that date.
3. Run `npm run check:release -- releases/<dataset>.json`.
4. Open a pull request, and merge it after the checks pass.
5. In **Actions**, select **Publish a Data Hub feed**, then **Run workflow**, and
   select the file. For several figures, start one run for each. The runs wait
   for each other.

The workflow refuses a file with an earlier period than the last one. It also
refuses changed numbers for the same period. Make those corrections in Boardwalk.

## Use a figure for the first time

A publisher connects the dataset in Boardwalk to the dataset that the Data Hub
uses for that figure, or creates one with **Create from example**. The first feed
after the connection waits for one approval. Later feeds publish without one.

## The datasets

| Dataset                 | Figure                                                                                                                                            | How often                          | What a new release holds                                                                       |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------- | ---------------------------------------------------------------------------------------------- |
| `electricity-price`     | [Residential electricity price](https://www.eia.gov/electricity/monthly/epm_table_grapher.php?t=epmt_5_6_a)                                       | Monthly                            | two New Jersey and two U.S. prices                                                             |
| `minimum-wage`          | [Minimum hourly wage](https://www.nj.gov/labor/wageandhour/assets/PDFs/minimumwage_postcard.pdf)                                                  | Yearly, in the fall                | the new rate as one more year; set the period to that year                                     |
| `unemployment-rate`     | [Unemployment rate](https://www.nj.gov/labor/lwdhome/press/2026/20261217_jobs.shtml)                                                              | Monthly                            | one more month, revised months, and the U.S. rate of the same month                            |
| `jobs-by-industry`      | [Jobs gained and lost by industry](https://www.nj.gov/labor/lwdhome/press/2026/20261217_jobs.shtml)                                               | Monthly                            | every monthly change from the newest file, the number of jobs, and the change in each industry |
| `metro-inflation`       | [Inflation in the New York–Newark metro area](https://www.bls.gov/regions/northeast/news-release/2026/consumerpriceindex_newyork_20261210.htm)    | Monthly                            | one more month and the U.S. rate of the same month                                             |
| `snap-participation`    | [People receiving SNAP](https://www.nj.gov/humanservices/dfd/news/reports/pdf/cps/2026/CPS_September2026.pdf)                                     | Monthly                            | one more month                                                                                 |
| `familycare-enrollment` | [NJ FamilyCare enrollment](https://www.nj.gov/humanservices/dmahs/documents/news/reports/enrollment_2026_11.pdf)                                  | Monthly                            | one more month and the five categories                                                         |
| `housing-permits`       | [New housing units permitted](https://fred.stlouisfed.org/data/NJBPPRIV)                                                                          | Monthly                            | one more month, revised months, and the total of the year so far                               |
| `precipitation`         | [Precipitation](https://climate.rutgers.edu/stateclim_v1/nclimdiv/index.php?elem=pcpn&stn=NJ00)                                                   | Monthly                            | one more month, revised months, and the total of the year so far                               |
| `temperature`           | [Average temperature](https://climate.rutgers.edu/stateclim_v1/nclimdiv/index.php?elem=avgt&stn=NJ00)                                             | Monthly                            | one more month and revised months                                                              |
| `property-tax-bill`     | [Average property tax bill](https://www.nj.gov/dca/dlgs/resources/Property_Tax/25_data/25taxes.xls)                                               | Yearly                             | one more year                                                                                  |
| `graduation-rate`       | [High school graduation rate](https://www.nj.gov/education/spr/adddata/doc/acgrdocs/AdjustedCohort4-YearGraduationRates_2022_2023_2024_2025.xlsx) | Yearly                             | one more class and the two student groups                                                      |
| `chronic-absence`       | [Students chronically absent](https://www.nj.gov/education/sprreports/download/DataFiles/2024-2025/Database_DistrictStateDetail.xlsx)             | Yearly                             | one more school year and the 13 grades                                                         |
| `state-budget`          | [State budget](https://pub.njleg.state.nj.us/publications/budget/FY%202027%20Appropriations%20Act%20Scoresheet.pdf)                               | Yearly, after the budget is signed | the total, the spending types and the departments                                              |
| `voter-registration`    | [Registered voters](https://www.nj.gov/state/elections/assets/pdf/svrs-reports/2026/2026-12-voter-registration-by-county.pdf)                     | Monthly                            | three county reports: this one, the one before it, and the one from a year before              |
| `household-income`      | [Median household income](https://www2.census.gov/library/publications/2026/demo/acsbr-028.pdf)                                                   | Yearly                             | New Jersey for two years, and the U.S., New York and Pennsylvania, with margins of error       |
| `median-rent`           | [Median rent](https://data.census.gov/table/ACSDT1Y2025.B25064)                                                                                   | Yearly                             | New Jersey, the U.S., New York and Pennsylvania, with margins of error                         |
| `uninsured-rate`        | [Residents without health insurance](https://www2.census.gov/library/publications/2026/demo/acsbr-027.pdf)                                        | Yearly                             | New Jersey, the U.S. and the two age groups, with margins of error                             |

The links go to the source of each sample. Many sources use a new address for each
report. Put the new address in `source.url`, because readers see it.

Boardwalk recognizes a figure by `source.seriesId`, `unit` and `geography`. Do not
change them. [Boardwalk's guide](../vendor/boardwalk/author-guide.md) lists the rules
for each figure.

## Sources that need care

- **October 2025** has no unemployment rate and no consumer price index, because of
  the federal government shutdown. Those months have an empty value and a reason.
  October 2026 has no 12-month inflation rate for the same reason.
- **Voter registration:** the county numbers must add up to the statewide total. The
  report of November 1, 2026 does not add up, so the sample uses November 3, 2026.
- **Precipitation, temperature, housing permits and jobs:** the source revises earlier
  months. Copy all months from the newest table.
- **SNAP, FamilyCare, property tax and the climate tables** print no publication date.
  Use the date of the file on the website, and say so in `methodNote`.
