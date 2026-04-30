import fastf1
import pickle
import time
import os
from glob import glob
from collections import defaultdict, Counter


Point_system = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1]
Driver_mapping = defaultdict(str)


def collect_data(start_year=1950, latest_year=2026):
    # Run once to collect all history results
    num_round = 0
    df_by_year = {}
    os.makedirs('dumps', exist_ok=True)

    while start_year <= latest_year:
        num_round += 1
        try:
            print(f'Loading {start_year} {num_round}...')
            Session = fastf1.get_session(start_year, num_round, 'Race')
            Session.load(laps=False, telemetry=False, weather=False, messages=False)
            df_by_year[(start_year, num_round)] = Session.results
        except ValueError:
            pickle.dump(df_by_year, open(os.path.join('dumps', f'dump_{start_year}.pkl'), 'wb'))
            df_by_year = {}
            start_year += 1
            print(f'Cannot find round , jump to year {start_year}')
            time.sleep(300)
            num_round = 0
        time.sleep(60)
    return

def read_all_data():
    data = {}
    file_list = glob(os.path.join('dumps', '*.pkl'))
    for dump_file in file_list:
        data |= pickle.load(open(dump_file, 'rb'))
    return data


def get_stat(data, mode, equal_year_weight=False, average=False, average_threshold=1):
    ''' 
    equal_year_weight: False = Use rounds to caclulate | True = Treat every year as equal weighting
    average: False = Sum of stat | True = Average by number of years / rounds
    average_threshold: Only return drivers attending more or equal than {threshold} (by year / rounds), affect only average
    '''
    driver_active_year = defaultdict(set)
    driver_active_round = defaultdict(set)
    year_num_round = defaultdict(int)
    if mode.lower() not in ['win', 'podium', 'point']:
        raise ValueError('Please enter a valid mode (win/podium/point)')
    
    if equal_year_weight:
        for index in data:
            year, num = index
            year_num_round[year] = num
        year_num_round[2026] = 22  # Hardcode: 2026 should have a total of 22 races
    
    if equal_year_weight:
        stat = defaultdict(float)
    else:
        stat = defaultdict(int)
        multiplier = 1
        
    for index, result in data.items():
        for driver, pos_str, name in zip(result['DriverId'], result['ClassifiedPosition'], result['FullName']):
            Driver_mapping[driver] = name
            year, num_round = index
            driver_active_year[driver].add(year)
            driver_active_round[driver].add(index)
            try:
                pos = int(pos_str)
            except ValueError:
                continue
            if equal_year_weight:
                multiplier = 1 / year_num_round[year]
            if mode == 'win':
                if pos == 1:
                    stat[driver] += 1 * multiplier
            elif mode == 'podium':
                if pos <= 3:
                    stat[driver] += 1 * multiplier
            else:
                if pos <= 10:
                    stat[driver] += Point_system[pos-1] * (multiplier/Point_system[0])
    
    if average:
        delete_drivers = []
        for d, value in stat.items():
            if equal_year_weight:  # average by active year
                num = len(driver_active_year[d])
            else:  # average by total round
                num = len(driver_active_round[d])
            if num >= average_threshold:
                stat[d] = value / num
            else:
                delete_drivers.append(d)
        for d in delete_drivers:
            stat.pop(d, None)
        
    result = {}
    for d, v in stat.items():
        result[Driver_mapping[d]] = v

    return result


if __name__ == '__main__':
    data = read_all_data()
    stat = get_stat(data, mode='win', equal_year_weight=True, average=True, average_threshold=0)
    print(Counter(stat))
